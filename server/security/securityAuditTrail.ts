export type SecurityEventOutcome = 'ALLOWED' | 'DENIED' | 'BLOCKED' | 'FAILED';

export interface SecurityAuditEvent {
  id: string;
  timestampUtc: string;
  category: 'AUTH' | 'RBAC' | 'SSRF' | 'QR' | 'GPS' | 'WORKFLOW' | 'PAYROLL' | 'EXPORT' | 'POLICY';
  action: string;
  outcome: SecurityEventOutcome;
  actorUid?: string;
  departmentId?: string;
  detail: string;
}

const MAX_RETAINED_EVENTS = 500;
const auditRingBuffer: SecurityAuditEvent[] = [];

const REDACT_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /(password|secret|token|authorization|apikey|api_key)\s*[:=]\s*\S+/gi
];

function sanitizeDetail(raw: string): string {
  let clean = raw || '';
  for (const pattern of REDACT_PATTERNS) {
    clean = clean.replace(pattern, '[REDACTED]');
  }
  return clean.slice(0, 320);
}

export function recordSecurityEvent(
  event: Omit<SecurityAuditEvent, 'id' | 'timestampUtc'>
): SecurityAuditEvent {
  const entry: SecurityAuditEvent = {
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestampUtc: new Date().toISOString(),
    category: event.category,
    action: event.action,
    outcome: event.outcome,
    actorUid: event.actorUid,
    departmentId: event.departmentId,
    detail: sanitizeDetail(event.detail)
  };
  auditRingBuffer.push(entry);
  if (auditRingBuffer.length > MAX_RETAINED_EVENTS) {
    auditRingBuffer.splice(0, auditRingBuffer.length - MAX_RETAINED_EVENTS);
  }
  return entry;
}

export function getRecentSecurityEvents(limit = 50): SecurityAuditEvent[] {
  return auditRingBuffer.slice(-Math.max(1, Math.min(limit, MAX_RETAINED_EVENTS))).reverse();
}

export function clearSecurityEventsForTest(): void {
  auditRingBuffer.length = 0;
}
