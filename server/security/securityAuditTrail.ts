import crypto from 'node:crypto';

export type SecurityEventOutcome = 'ALLOWED' | 'DENIED' | 'BLOCKED' | 'FAILED';

export interface SecurityAuditEvent {
  id: string;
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
}

const MAX_RETAINED_EVENTS = 500;
const auditRingBuffer: SecurityAuditEvent[] = [];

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

export function recordSecurityEvent(
  event: Omit<SecurityAuditEvent, 'id' | 'timestampUtc' | 'correlationId'> & { correlationId?: string }
): SecurityAuditEvent {
  const entry: SecurityAuditEvent = {
    id: `sec-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    correlationId: event.correlationId || crypto.randomUUID(),
    timestampUtc: new Date().toISOString(),
    category: event.category,
    action: event.action,
    outcome: event.outcome,
    reasonCode: event.reasonCode,
    actorUid: event.actorUid,
    departmentId: event.departmentId,
    targetId: event.targetId,
    detail: sanitizeSecurityDetail(event.detail)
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
