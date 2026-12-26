import dns from 'node:dns/promises';
import net from 'node:net';
import { recordSecurityEvent } from './securityAuditTrail.ts';

export interface GatewayAllowlistEntry {
  hostname: string;
  port?: string;
}

export interface GatewayValidationOptions {
  allowlistRaw?: string;
  dnsLookup?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
  actorUid?: string;
  departmentId?: string;
}

export interface GatewayValidationResult {
  allowed: boolean;
  normalizedUrl?: string;
  code?: string;
  reason?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
  '169.254.169.254',
  '0.0.0.0'
]);

const DEFAULT_TIMEOUT_MS = 2500;
const MAX_TIMEOUT_MS = 3000;
const MAX_RESPONSE_BYTES = 1_048_576; // 1 MB hard cap

export function parseGatewayAllowlist(raw?: string): GatewayAllowlistEntry[] {
  const source = raw ?? process.env.LHSE_GATEWAY_ALLOWLIST ?? '';
  return source
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .map((entry) => {
      // Strip optional scheme if configured as https://host:port
      const cleaned = entry.replace(/^https?:\/\//, '').split('/')[0];
      const lastColon = cleaned.lastIndexOf(':');
      if (lastColon > 0 && !cleaned.includes(']')) {
        return {
          hostname: cleaned.slice(0, lastColon),
          port: cleaned.slice(lastColon + 1)
        };
      }
      return { hostname: cleaned };
    })
    .filter((item) => item.hostname.length > 0);
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true; // fail closed on malformed IPv4
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const ipVersion = net.isIP(ip);
  if (ipVersion === 4) {
    return isPrivateIpv4(ip);
  }
  if (ipVersion === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:169.254.169.254
    const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (v4Mapped) return isPrivateIpv4(v4Mapped[1]);
    // Unique local fc00::/7 (fc.. or fd..), link-local fe80::/10 (fe8..feb), multicast ff..
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/i.test(ip)) return true;
    // Discard/documentation/deprecated prefixes
    if (ip.startsWith('2001:db8:') || ip.startsWith('100::')) return true;
    return false;
  }
  return true; // Fail closed on unparseable address
}

export async function validateGatewayEndpointUrl(
  rawUrl: string,
  options: GatewayValidationOptions = {}
): Promise<GatewayValidationResult> {
  const trimmed = (rawUrl || '').trim();
  const auditBlock = (code: string, reason: string): GatewayValidationResult => {
    recordSecurityEvent({
      category: 'SSRF',
      action: 'GATEWAY_URL_REJECTED',
      outcome: 'BLOCKED',
      actorUid: options.actorUid,
      departmentId: options.departmentId,
      detail: `${code}: ${reason}`
    });
    return { allowed: false, code, reason };
  };

  if (!trimmed || trimmed.length > 200) {
    return auditBlock('GATEWAY_URL_INVALID', 'Gateway URL is empty or exceeds 200 characters');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return auditBlock('GATEWAY_URL_MALFORMED', 'Gateway URL could not be parsed');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return auditBlock('GATEWAY_PROTOCOL_DENIED', `Disallowed protocol: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    return auditBlock('GATEWAY_CREDENTIALS_DENIED', 'Embedded URL credentials are prohibited');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    return auditBlock('GATEWAY_HOST_EMPTY', 'Gateway hostname is missing');
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    return auditBlock('GATEWAY_HOST_BLOCKED', `Blocked internal/metadata hostname: ${hostname}`);
  }

  // Block direct private/loopback/metadata IP literals immediately
  if (net.isIP(hostname) !== 0 && isPrivateOrReservedIp(hostname)) {
    return auditBlock('GATEWAY_PRIVATE_IP_BLOCKED', `Private or reserved IP literal blocked: ${hostname}`);
  }

  // Enforce strict server-configured allowlist (default-deny!)
  const allowlist = parseGatewayAllowlist(options.allowlistRaw);
  if (allowlist.length === 0) {
    return auditBlock(
      'GATEWAY_ALLOWLIST_EMPTY',
      'No trusted gateway hostnames configured in LHSE_GATEWAY_ALLOWLIST. Use offline USB/buffered batch sync or configure trusted gateway allowlist.'
    );
  }

  const effectivePort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
  const isAllowlisted = allowlist.some((entry) => {
    if (entry.hostname !== hostname) return false;
    if (entry.port && entry.port !== effectivePort) return false;
    return true;
  });

  if (!isAllowlisted) {
    return auditBlock(
      'GATEWAY_HOST_NOT_ALLOWLISTED',
      `Gateway host "${hostname}:${effectivePort}" is not in LHSE_GATEWAY_ALLOWLIST`
    );
  }

  // Resolve DNS and confirm ZERO resolved records map to private/loopback/metadata ranges (anti DNS-rebinding)
  if (net.isIP(hostname) === 0) {
    const lookupFn =
      options.dnsLookup ||
      ((h: string) => dns.lookup(h, { all: true }));
    try {
      const addresses = await lookupFn(hostname);
      if (!addresses || addresses.length === 0) {
        return auditBlock('GATEWAY_DNS_EMPTY', `Hostname "${hostname}" did not resolve`);
      }
      for (const addr of addresses) {
        if (isPrivateOrReservedIp(addr.address)) {
          return auditBlock(
            'GATEWAY_DNS_PRIVATE_IP_BLOCKED',
            `Resolved IP "${addr.address}" for "${hostname}" is in a blocked private/reserved range`
          );
        }
      }
    } catch {
      return auditBlock('GATEWAY_DNS_FAILED', `DNS resolution failed for "${hostname}"`);
    }
  }

  recordSecurityEvent({
    category: 'SSRF',
    action: 'GATEWAY_URL_VALIDATED',
    outcome: 'ALLOWED',
    actorUid: options.actorUid,
    departmentId: options.departmentId,
    detail: `Validated allowlisted gateway host ${hostname}:${effectivePort}`
  });

  return { allowed: true, normalizedUrl: parsed.toString() };
}

export async function safeFetchGatewayBatch(
  rawUrl: string,
  options: GatewayValidationOptions & {
    timeoutMs?: number;
    maxBytes?: number;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<
  | { ok: true; text: string; contentType: string; bytesRead: number }
  | { ok: false; code: string; message: string }
> {
  const validation = await validateGatewayEndpointUrl(rawUrl, options);
  if (!validation.allowed || !validation.normalizedUrl) {
    return {
      ok: false,
      code: validation.code || 'GATEWAY_URL_REJECTED',
      message: validation.reason || 'Gateway endpoint blocked by SSRF security policy'
    };
  }

  const timeoutMs = Math.min(MAX_TIMEOUT_MS, Math.max(500, options.timeoutMs ?? DEFAULT_TIMEOUT_MS));
  const maxBytes = Math.min(MAX_RESPONSE_BYTES, Math.max(1024, options.maxBytes ?? MAX_RESPONSE_BYTES));
  const fetchFn = options.fetchImpl ?? fetch;

  const controller = new AbortController();
  let timedOut = false;
  const timeoutTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const resp = await fetchFn(validation.normalizedUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'text/plain, text/csv, application/json' },
      signal: controller.signal
    });

    if (resp.status >= 300 && resp.status < 400) {
      recordSecurityEvent({
        category: 'SSRF',
        action: 'GATEWAY_REDIRECT_BLOCKED',
        outcome: 'BLOCKED',
        actorUid: options.actorUid,
        departmentId: options.departmentId,
        detail: `HTTP ${resp.status} redirect rejected`
      });
      return {
        ok: false,
        code: 'GATEWAY_REDIRECT_BLOCKED',
        message: 'Gateway HTTP redirects are prohibited by security policy'
      };
    }

    if (!resp.ok) {
      return {
        ok: false,
        code: `HTTP_${resp.status}`,
        message: `Gateway responded with HTTP ${resp.status} ${resp.statusText}`
      };
    }

    const declaredLength = Number(resp.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        code: 'GATEWAY_RESPONSE_TOO_LARGE',
        message: `Gateway response exceeds ${maxBytes} byte limit`
      };
    }

    const contentType = resp.headers.get('content-type') || '';
    if (!resp.body) {
      const text = await resp.text();
      if (Buffer.byteLength(text, 'utf8') > maxBytes) {
        return {
          ok: false,
          code: 'GATEWAY_RESPONSE_TOO_LARGE',
          message: `Gateway response exceeds ${maxBytes} byte limit`
        };
      }
      return { ok: true, text, contentType, bytesRead: Buffer.byteLength(text, 'utf8') };
    }

    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          return {
            ok: false,
            code: 'GATEWAY_RESPONSE_TOO_LARGE',
            message: `Gateway response exceeded ${maxBytes} byte safety limit`
          };
        }
        chunks.push(value);
      }
    }

    const combined = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    return {
      ok: true,
      text: combined.toString('utf8'),
      contentType,
      bytesRead: totalBytes
    };
  } catch (err) {
    const isTimeout =
      timedOut ||
      (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError'));
    const isRedirect = err instanceof TypeError && /redirect/i.test(err.message);
    return {
      ok: false,
      code: isRedirect
        ? 'GATEWAY_REDIRECT_BLOCKED'
        : isTimeout
        ? 'GATEWAY_TIMEOUT'
        : 'GATEWAY_CONNECTION_FAILED',
      message: isRedirect
        ? 'Gateway redirect rejected by SSRF guard'
        : err instanceof Error
        ? `Gateway request failed (${err.message})`
        : 'Gateway unreachable'
    };
  } finally {
    clearTimeout(timeoutTimer);
  }
}
