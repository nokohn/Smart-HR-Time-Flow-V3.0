import crypto from 'node:crypto';

export type SecurityEventOutcome = 'ALLOWED' | 'DENIED' | 'BLOCKED' | 'FAILED';

export interface SecurityAuditEvent {
  id: string;
  sequence: number;
  correlationId: string;
  timestampUtc: string;
  category: 'AUTH' | 'RBAC' | 'SSRF' | 'QR' | 'GPS' | 'WORKFLOW' | 'PAYROLL' | 'EXPORT' | 'POLICY' | 'IMPORT';
  action: string;
  outcome: SecurityEventOutcome;
  reasonCode?: string;
  actorUid?: string;
  departmentId?: string;
  targetId?: string;
  detail: string;
  prevHash: string;
  entryHash: string;
}

export interface SecurityAuditChainVerification {
  valid: boolean;
  checkedCount: number;
  totalSequence: number;
  headHash: string;
  brokenAtSequence?: number;
  structuredLoggingEnabled: boolean;
}

const MAX_RETAINED_EVENTS = 500;
const GENESIS_HASH = '0'.repeat(64);
const auditRingBuffer: SecurityAuditEvent[] = [];
let nextSequence = 1;
let latestHash = GENESIS_HASH;

const REDACT_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /(password|secret|token|authorization|apikey|api_key|private_key)\s*[:=]\s*\S+/gi
];

export function sanitizeSecurityDetail(raw: string): string {
  let clean = raw || '';
  for (const pattern of REDACT_PATTERNS) {
    clean = clean.replace(pattern, '[REDACTED]');
  }
  return clean.slice(0, 320);
}

function computeAuditEntryHash(
  entry: Omit<SecurityAuditEvent, 'entryHash'>
): string {
  const canonical = JSON.stringify({
    id: entry.id,
    sequence: entry.sequence,
    correlationId: entry.correlationId,
    timestampUtc: entry.timestampUtc,
    category: entry.category,
    action: entry.action,
    outcome: entry.outcome,
    reasonCode: entry.reasonCode ?? null,
    actorUid: entry.actorUid ?? null,
    departmentId: entry.departmentId ?? null,
    targetId: entry.targetId ?? null,
    detail: entry.detail,
    prevHash: entry.prevHash
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function isStructuredSecurityLoggingEnabled(): boolean {
  if (process.env.LHSE_STRUCTURED_SECURITY_LOGS === 'false') return false;
  if (process.env.LHSE_STRUCTURED_SECURITY_LOGS === 'true') return true;
  return process.env.NODE_ENV !== 'test' && !process.env.VITEST;
}

function emitStructuredCloudLog(entry: SecurityAuditEvent): void {
  if (!isStructuredSecurityLoggingEnabled()) return;
  const severity =
    entry.outcome === 'BLOCKED' || entry.outcome === 'DENIED'
      ? 'WARNING'
      : entry.outcome === 'FAILED'
      ? 'ERROR'
      : 'INFO';
  const payload = {
    severity,
    message: `[LHSE-SECURITY] ${entry.category}:${entry.action} (${entry.outcome})`,
    'logging.googleapis.com/labels': {
      service: 'smart-hr-time-flow',
      category: entry.category,
      outcome: entry.outcome,
      departmentId: entry.departmentId || 'LHSE'
    },
    lhseSecurityEvent: entry
  };
  try {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  } catch {
    // Non-fatal if stdout is closed
  }
}

export function recordSecurityEvent(
  event: Omit<SecurityAuditEvent, 'id' | 'sequence' | 'timestampUtc' | 'correlationId' | 'prevHash' | 'entryHash'> & {
    correlationId?: string;
  }
): SecurityAuditEvent {
  const base: Omit<SecurityAuditEvent, 'entryHash'> = {
    id: `sec-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    sequence: nextSequence,
    correlationId: event.correlationId || crypto.randomUUID(),
    timestampUtc: new Date().toISOString(),
    category: event.category,
    action: event.action,
    outcome: event.outcome,
    reasonCode: event.reasonCode,
    actorUid: event.actorUid,
    departmentId: event.departmentId,
    targetId: event.targetId,
    detail: sanitizeSecurityDetail(event.detail),
    prevHash: latestHash
  };
  const entryHash = computeAuditEntryHash(base);
  const entry: SecurityAuditEvent = { ...base, entryHash };

  nextSequence += 1;
  latestHash = entryHash;
  auditRingBuffer.push(entry);
  if (auditRingBuffer.length > MAX_RETAINED_EVENTS) {
    auditRingBuffer.splice(0, auditRingBuffer.length - MAX_RETAINED_EVENTS);
  }
  emitStructuredCloudLog(entry);
  return entry;
}

export function verifySecurityAuditChain(): SecurityAuditChainVerification {
  let prevExpected = auditRingBuffer.length > 0 ? auditRingBuffer[0].prevHash : GENESIS_HASH;
  for (let i = 0; i < auditRingBuffer.length; i += 1) {
    const item = auditRingBuffer[i];
    if (i > 0 && item.prevHash !== prevExpected) {
      return {
        valid: false,
        checkedCount: i,
        totalSequence: nextSequence - 1,
        headHash: latestHash,
        brokenAtSequence: item.sequence,
        structuredLoggingEnabled: isStructuredSecurityLoggingEnabled()
      };
    }
    const { entryHash, ...rest } = item;
    const recomputed = computeAuditEntryHash(rest);
    if (recomputed !== entryHash) {
      return {
        valid: false,
        checkedCount: i,
        totalSequence: nextSequence - 1,
        headHash: latestHash,
        brokenAtSequence: item.sequence,
        structuredLoggingEnabled: isStructuredSecurityLoggingEnabled()
      };
    }
    prevExpected = entryHash;
  }
  return {
    valid: true,
    checkedCount: auditRingBuffer.length,
    totalSequence: nextSequence - 1,
    headHash: latestHash,
    structuredLoggingEnabled: isStructuredSecurityLoggingEnabled()
  };
}

export function getRecentSecurityEvents(limit = 50): SecurityAuditEvent[] {
  return auditRingBuffer.slice(-Math.max(1, Math.min(limit, MAX_RETAINED_EVENTS))).reverse();
}

export function clearSecurityEventsForTest(): void {
  auditRingBuffer.length = 0;
  nextSequence = 1;
  latestHash = GENESIS_HASH;
}
