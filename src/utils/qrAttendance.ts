import type { EmployeeRecord, QrSessionRecord } from '../types/enterprise.ts';

export type QrKioskEventType = 'CHECK_IN' | 'CHECK_OUT';

export interface ParsedSignedOfficeQr {
  kind: 'OFFICE_QR';
  id: string;
  departmentId: string;
  officeCode?: string;
  nonce: string;
  expiresAt: string;
  signature: string;
}

export interface ParsedEmployeeBadgeQr {
  kind: 'EMPLOYEE_BADGE';
  employeeCode: string;
  employeeId?: string;
}

export interface ParsedUnknownQr {
  kind: 'UNKNOWN';
  raw: string;
}

export type ParsedQrScanPayload = ParsedSignedOfficeQr | ParsedEmployeeBadgeQr | ParsedUnknownQr;

/**
 * Encodes a server-signed QR attendance session into a compact, scanner-friendly payload.
 * Pipe-delimited format avoids collisions with ISO timestamps containing colons/dots.
 */
export function encodeSignedOfficeQrToken(
  session: Pick<QrSessionRecord, 'id' | 'departmentId' | 'nonce' | 'expiresAt' | 'signature'>,
  officeCode?: string
): string {
  const safeOffice = (officeCode || session.departmentId || 'VTE-HQ').replace(/\|/g, '').trim();
  return [
    'LHSE-QR',
    session.id,
    session.departmentId,
    safeOffice,
    session.nonce,
    session.expiresAt,
    session.signature
  ].join('|');
}

/**
 * Encodes an employee's scannable personal LHSE QR Badge payload.
 */
export function encodeEmployeeBadgeQr(employee: Pick<EmployeeRecord, 'id' | 'employeeCode'>): string {
  return `LHSE-EMP|${employee.employeeCode.trim()}|${employee.id.trim()}`;
}

/**
 * Parses a raw string decoded from a QR code or typed/scanned via USB barcode gun.
 * Supports:
 * 1. Pipe-delimited LHSE Office QR: LHSE-QR|<id>|<departmentId>|<officeCode>|<nonce>|<expiresAt>|<signature>
 * 2. Legacy 5-part dot format: <id>.<departmentId>.<nonce>.<expiresAt>.<signature>
 * 3. Pipe-delimited LHSE Employee Badge: LHSE-EMP|<employeeCode>|<employeeId?>
 * 4. JSON payload: {"type":"LHSE_EMP","employeeCode":"..."} or {"id":"...","departmentId":"...","nonce":"...","expiresAt":"...","signature":"..."}
 * 5. Raw employee code (e.g. LHSE-001 or EMP-102)
 */
export function parseQrScanPayload(rawInput: string): ParsedQrScanPayload {
  const raw = (rawInput || '').trim();
  if (!raw) {
    return { kind: 'UNKNOWN', raw: '' };
  }

  // 1. Pipe-delimited LHSE Office QR
  if (raw.startsWith('LHSE-QR|')) {
    const parts = raw.split('|');
    if (parts.length >= 7) {
      const [, id, departmentId, officeCode, nonce, expiresAt, signature] = parts;
      if (id && departmentId && nonce && expiresAt && signature) {
        return {
          kind: 'OFFICE_QR',
          id: id.trim(),
          departmentId: departmentId.trim(),
          officeCode: officeCode.trim() || undefined,
          nonce: nonce.trim(),
          expiresAt: expiresAt.trim(),
          signature: signature.trim()
        };
      }
    }
  }

  // 2. Pipe-delimited LHSE Employee Badge
  if (raw.startsWith('LHSE-EMP|')) {
    const parts = raw.split('|');
    const employeeCode = (parts[1] || '').trim();
    const employeeId = (parts[2] || '').trim() || undefined;
    if (employeeCode || employeeId) {
      return {
        kind: 'EMPLOYEE_BADGE',
        employeeCode: employeeCode || employeeId || '',
        employeeId
      };
    }
  }

  // 3. JSON payload (office QR or employee badge)
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (
        typeof parsed.id === 'string' &&
        typeof parsed.departmentId === 'string' &&
        typeof parsed.nonce === 'string' &&
        typeof parsed.expiresAt === 'string' &&
        typeof parsed.signature === 'string'
      ) {
        return {
          kind: 'OFFICE_QR',
          id: parsed.id,
          departmentId: parsed.departmentId,
          officeCode: typeof parsed.officeCode === 'string' ? parsed.officeCode : undefined,
          nonce: parsed.nonce,
          expiresAt: parsed.expiresAt,
          signature: parsed.signature
        };
      }
      if (typeof parsed.employeeCode === 'string' && parsed.employeeCode.trim()) {
        return {
          kind: 'EMPLOYEE_BADGE',
          employeeCode: parsed.employeeCode.trim(),
          employeeId: typeof parsed.employeeId === 'string' ? parsed.employeeId.trim() : undefined
        };
      }
    } catch {
      // Fall through to delimiter / raw code parsing
    }
  }

  // 4. Dot-delimited legacy signed QR format: <id>.<departmentId>.<nonce>.<expiresAt>.<signature>
  // Note: ISO timestamps contain `.SSS` milliseconds, so re-join middle segments if 6 parts exist.
  if (raw.startsWith('qr-') && raw.includes('.')) {
    const parts = raw.split('.');
    if (parts.length === 5) {
      const [id, departmentId, nonce, expiresAt, signature] = parts;
      if (id && departmentId && nonce && expiresAt && signature) {
        return { kind: 'OFFICE_QR', id, departmentId, nonce, expiresAt, signature };
      }
    } else if (parts.length === 6 && parts[4].endsWith('Z')) {
      const [id, departmentId, nonce, isoPrefix, isoMillis, signature] = parts;
      return {
        kind: 'OFFICE_QR',
        id,
        departmentId,
        nonce,
        expiresAt: `${isoPrefix}.${isoMillis}`,
        signature
      };
    }
  }

  // 5. Direct employee code / badge string (alphanumeric with dashes/underscores, 3..48 chars)
  if (/^[A-Za-z0-9][A-Za-z0-9_-]{2,47}$/.test(raw)) {
    return {
      kind: 'EMPLOYEE_BADGE',
      employeeCode: raw
    };
  }

  return { kind: 'UNKNOWN', raw };
}

/**
 * Matches a parsed employee badge against the active employee directory.
 */
export function resolveEmployeeForBadge(
  badge: Pick<ParsedEmployeeBadgeQr, 'employeeCode' | 'employeeId'>,
  employees: ReadonlyArray<EmployeeRecord>
): EmployeeRecord | null {
  const codeNorm = badge.employeeCode.trim().toLowerCase();
  const idNorm = (badge.employeeId || '').trim().toLowerCase();

  if (idNorm) {
    const byId = employees.find((e) => e.id.trim().toLowerCase() === idNorm);
    if (byId) return byId;
  }
  if (codeNorm) {
    const byCode = employees.find(
      (e) =>
        (e.employeeCode || '').trim().toLowerCase() === codeNorm ||
        e.id.trim().toLowerCase() === codeNorm
    );
    if (byCode) return byCode;
  }
  return null;
}

/**
 * Builds an append-only Firestore-safe idempotency key & doc ID for QR Kiosk check-ins/outs.
 */
export function buildQrKioskAttendanceIds(
  employeeId: string,
  workDate: string,
  eventType: QrKioskEventType,
  officeCode: string
): { idempotencyKey: string; docId: string } {
  const cleanEmp = employeeId.replace(/[^A-Za-z0-9_-]/g, '-');
  const cleanOffice = (officeCode || 'VTE-HQ').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() || 'VTEHQ';
  const suffix = eventType === 'CHECK_OUT' ? 'OUT' : 'IN';
  const idempotencyKey = `${cleanEmp}_${workDate}_QR_${suffix}_${cleanOffice}`;
  const docId = `att-${idempotencyKey}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);
  return { idempotencyKey, docId };
}

/**
 * Computes remaining seconds until a QR session expires and formats as MM:SS.
 */
export function getQrSessionRemainingSeconds(expiresAt?: string | null, nowMs = Date.now()): number {
  if (!expiresAt) return 0;
  const expiryMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiryMs)) return 0;
  return Math.max(0, Math.floor((expiryMs - nowMs) / 1000));
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
