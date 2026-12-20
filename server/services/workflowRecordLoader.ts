import crypto from 'node:crypto';
import type { AuthenticatedContext } from '../middleware/auth.ts';
import { getServerFirebaseConfig } from '../middleware/auth.ts';
import type { ActiveDelegation, WorkflowModule } from './workflowEngine.ts';

export interface AuthoritativeWorkflowRecord {
  collection: string;
  recordId: string;
  organizationId: string;
  departmentId: string;
  currentStatus: string;
  creatorUid: string;
  approvedByUids: string[];
  requiredApprovers: number;
  version: number;
  updateTime?: string;
  rawFields: Record<string, unknown>;
}

export type WorkflowRecordLoadResult =
  | { status: 'FOUND'; record: AuthoritativeWorkflowRecord }
  | { status: 'NOT_FOUND' }
  | { status: 'FORBIDDEN'; message: string }
  | { status: 'UNAVAILABLE'; message: string }
  | { status: 'INVALID'; message: string };

export type DelegationLoadResult =
  | { status: 'FOUND'; delegation: ActiveDelegation }
  | { status: 'NOT_FOUND' }
  | { status: 'FORBIDDEN'; message: string }
  | { status: 'UNAVAILABLE'; message: string }
  | { status: 'INVALID'; message: string };

export type WorkflowCommitResult =
  | {
      ok: true;
      nextVersion: number;
      persistedStatus?: string;
      auditLogId: string;
      balanceDocId?: string;
      remainingDays?: number;
      idempotencyDocId?: string;
    }
  | {
      ok: false;
      statusCode: number;
      code: string;
      message: string;
      availableDays?: number;
      requestedDays?: number;
    };

const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MODULE_COLLECTION_MAP: Record<Exclude<WorkflowModule, 'OVERTIME'>, string[]> = {
  LEAVE: ['leave_requests'],
  TRANSFER: ['employee_transfers'],
  DOCUMENT: ['documents'],
  PROCUREMENT: ['purchase_requests'],
  CONTRACT: ['contracts'],
  FLEET: ['vehicle_bookings'],
  PAYROLL: ['payroll_records'],
  BUSINESS_TRIP: ['business_trips'],
  BENEFIT: ['benefit_requests'],
  KPI: ['kpi_checkins', 'kpi_evaluations'],
  ATTENDANCE_CORRECTION: ['attendance_corrections']
};

export function resolveAuthoritativeCollection(
  module: WorkflowModule,
  requestedCollection?: string
): string | null {
  if (module === 'OVERTIME') return null;
  const allowed = MODULE_COLLECTION_MAP[module];
  if (!allowed || allowed.length === 0) return null;
  if (!requestedCollection) return allowed[0];
  return allowed.includes(requestedCollection) ? requestedCollection : null;
}

/**
 * V3.2.1 (V321-006): Compute deterministic SHA-256 request digest binding an idempotency key
 * to the exact actor, module, collection, recordId, action, expectedVersion, and reason.
 * Document ID is keyed by (actorUid, idempotencyKey) so reusing the same key with a different
 * payload deterministically collides and triggers 409 IDEMPOTENCY_CONFLICT.
 */
export function computeWorkflowIdempotencyDigest(params: {
  actorUid: string;
  module: string;
  collection: string;
  recordId: string;
  action: string;
  expectedVersion?: number;
  reason?: string;
  idempotencyKey: string;
}): { digestHex: string; docId: string } {
  const trimmedKey = params.idempotencyKey.trim();
  const canonical = JSON.stringify({
    actorUid: params.actorUid,
    module: params.module,
    collection: params.collection,
    recordId: params.recordId,
    action: params.action,
    expectedVersion: params.expectedVersion ?? null,
    reason: (params.reason || '').trim(),
    idempotencyKey: trimmedKey
  });
  const digestHex = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
  const keyHash = crypto
    .createHash('sha256')
    .update(`${params.actorUid}:${trimmedKey}`, 'utf8')
    .digest('hex');
  return {
    digestHex,
    docId: `wfi-${keyHash.slice(0, 48)}`
  };
}

export interface DurableWorkflowIdempotencyRecord {
  docId: string;
  actorUid: string;
  digest: string;
  module: string;
  collection: string;
  recordId: string;
  action: string;
  nextStatus?: string;
  nextVersion?: number;
  auditLogId?: string;
  balanceDocId?: string;
  remainingDays?: number;
  createdAt?: string;
}

export type DurableIdempotencyLookupResult =
  | { status: 'FOUND'; record: DurableWorkflowIdempotencyRecord }
  | { status: 'NOT_FOUND' }
  | { status: 'UNAVAILABLE'; message: string };

// =========================================================================
// FIRESTORE REST VALUE DECODER / ENCODER
// =========================================================================
interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

export function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if (val.stringValue !== undefined) return val.stringValue;
  if (val.integerValue !== undefined) return Number(val.integerValue);
  if (val.doubleValue !== undefined) return Number(val.doubleValue);
  if (val.booleanValue !== undefined) return val.booleanValue;
  if (val.timestampValue !== undefined) return val.timestampValue;
  if (val.nullValue !== undefined) return null;
  if (val.arrayValue !== undefined) {
    return (val.arrayValue.values || []).map((item) => decodeFirestoreValue(item));
  }
  if (val.mapValue !== undefined) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function decodeFirestoreDocumentFields(
  fields: Record<string, FirestoreRestValue> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

export function encodeFirestoreValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

// =========================================================================
// TEST-ONLY HOOKS (STRICTLY GUARDED TO TEST RUNTIME)
// =========================================================================
type RecordLoaderHook = (
  module: WorkflowModule,
  recordId: string,
  actor: AuthenticatedContext,
  requestedCollection?: string
) => Promise<WorkflowRecordLoadResult>;

type DelegationLoaderHook = (
  delegationId: string,
  actor: AuthenticatedContext
) => Promise<DelegationLoadResult>;

export interface WorkflowCommitParams {
  record: AuthoritativeWorkflowRecord;
  module: WorkflowModule;
  action: string;
  nextStatus: string;
  actor: AuthenticatedContext;
  serverTimestampUtc: string;
  reason?: string;
  nextApprovedByUids?: string[];
  idempotencyKey?: string;
  expectedVersion?: number;
}

type CommitHook = (params: WorkflowCommitParams) => Promise<WorkflowCommitResult>;

interface LeaveBalanceDocSnapshot {
  exists: boolean;
  updateTime?: string;
  fields?: Record<string, unknown>;
}

type LeaveBalanceLoaderHook = (
  balanceDocId: string,
  leaveTypeId: string,
  actor: AuthenticatedContext
) => Promise<{
  balance: LeaveBalanceDocSnapshot;
  leaveTypeEntitlementDays?: number;
}>;

type IdempotencyLoaderHook = (
  docId: string,
  actor: AuthenticatedContext
) => Promise<DurableIdempotencyLookupResult>;

let recordLoaderTestHook: RecordLoaderHook | null = null;
let delegationLoaderTestHook: DelegationLoaderHook | null = null;
let commitTestHook: CommitHook | null = null;
let leaveCommitTestHook: CommitHook | null = null;
let leaveBalanceLoaderTestHook: LeaveBalanceLoaderHook | null = null;
let idempotencyLoaderTestHook: IdempotencyLoaderHook | null = null;

function assertTestRuntime(): void {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    throw new Error('Workflow record loader test hooks are strictly disabled outside test environments');
  }
}

export function setWorkflowRecordLoaderTestHooks(hooks: {
  loadRecord?: RecordLoaderHook | null;
  loadDelegation?: DelegationLoaderHook | null;
  commitTransition?: CommitHook | null;
  commitLeaveDecision?: CommitHook | null;
  loadLeaveBalance?: LeaveBalanceLoaderHook | null;
  loadIdempotency?: IdempotencyLoaderHook | null;
}): void {
  assertTestRuntime();
  if ('loadRecord' in hooks) recordLoaderTestHook = hooks.loadRecord ?? null;
  if ('loadDelegation' in hooks) delegationLoaderTestHook = hooks.loadDelegation ?? null;
  if ('commitTransition' in hooks) commitTestHook = hooks.commitTransition ?? null;
  if ('commitLeaveDecision' in hooks) leaveCommitTestHook = hooks.commitLeaveDecision ?? null;
  if ('loadLeaveBalance' in hooks) leaveBalanceLoaderTestHook = hooks.loadLeaveBalance ?? null;
  if ('loadIdempotency' in hooks) idempotencyLoaderTestHook = hooks.loadIdempotency ?? null;
}

export async function loadDurableWorkflowIdempotency(
  docId: string,
  actor: AuthenticatedContext
): Promise<DurableIdempotencyLookupResult> {
  if (idempotencyLoaderTestHook) {
    return idempotencyLoaderTestHook(docId, actor);
  }
  if (!SAFE_ID_REGEX.test(docId)) {
    return { status: 'NOT_FOUND' };
  }
  if (!actor.idToken) {
    return { status: 'UNAVAILABLE', message: 'Missing caller token for idempotency lookup' };
  }
  const fetched = await fetchSingleFirestoreDoc('workflow_idempotency', docId, actor.idToken);
  if (fetched.status === 'NOT_FOUND') {
    return { status: 'NOT_FOUND' };
  }
  if (fetched.status === 'ERROR') {
    return { status: 'UNAVAILABLE', message: fetched.message };
  }
  const f = fetched.fields;
  const digest = typeof f.digest === 'string' ? f.digest : typeof f.requestDigest === 'string' ? f.requestDigest : '';
  const actorUid = typeof f.actorUid === 'string' ? f.actorUid : '';
  if (!digest || !actorUid) {
    return { status: 'UNAVAILABLE', message: 'Malformed durable idempotency record' };
  }
  return {
    status: 'FOUND',
    record: {
      docId,
      actorUid,
      digest,
      module: typeof f.module === 'string' ? f.module : '',
      collection: typeof f.collection === 'string' ? f.collection : '',
      recordId: typeof f.recordId === 'string' ? f.recordId : '',
      action: typeof f.action === 'string' ? f.action : '',
      nextStatus: typeof f.nextStatus === 'string' ? f.nextStatus : undefined,
      nextVersion: typeof f.nextVersion === 'number' ? f.nextVersion : undefined,
      auditLogId: typeof f.auditLogId === 'string' ? f.auditLogId : undefined,
      balanceDocId: typeof f.balanceDocId === 'string' ? f.balanceDocId : undefined,
      remainingDays: typeof f.remainingDays === 'number' ? f.remainingDays : undefined,
      createdAt: typeof f.createdAt === 'string' ? f.createdAt : undefined
    }
  };
}

// =========================================================================
// AUTHORITATIVE FIRESTORE RECORD LOADER
// =========================================================================
export async function loadAuthoritativeWorkflowRecord(
  module: WorkflowModule,
  recordId: string,
  actor: AuthenticatedContext,
  requestedCollection?: string
): Promise<WorkflowRecordLoadResult> {
  if (recordLoaderTestHook) {
    return recordLoaderTestHook(module, recordId, actor, requestedCollection);
  }

  if (!SAFE_ID_REGEX.test(recordId)) {
    return { status: 'INVALID', message: 'Invalid workflow record identifier' };
  }

  const collection = resolveAuthoritativeCollection(module, requestedCollection);
  if (!collection) {
    return { status: 'INVALID', message: `Unsupported workflow module or collection (${module})` };
  }

  if (!actor.idToken) {
    return { status: 'FORBIDDEN', message: 'Missing verified caller token for authoritative record lookup' };
  }

  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return { status: 'UNAVAILABLE', message: 'Firebase project configuration missing on server' };
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(recordId)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${actor.idToken}` },
      signal: controller.signal
    });

    if (res.status === 404) {
      return { status: 'NOT_FOUND' };
    }
    if (res.status === 401 || res.status === 403) {
      return { status: 'FORBIDDEN', message: `Access denied reading ${collection}/${recordId}` };
    }
    if (!res.ok) {
      return { status: 'UNAVAILABLE', message: `Firestore lookup failed (HTTP ${res.status})` };
    }

    const docJson = (await res.json()) as {
      fields?: Record<string, FirestoreRestValue>;
      updateTime?: string;
    };
    const rawFields = decodeFirestoreDocumentFields(docJson.fields);

    const organizationId = typeof rawFields.organizationId === 'string' ? rawFields.organizationId : '';
    const departmentId =
      typeof rawFields.departmentId === 'string'
        ? rawFields.departmentId
        : typeof rawFields.fromDepartmentId === 'string'
        ? rawFields.fromDepartmentId
        : '';
    const currentStatus = typeof rawFields.status === 'string' ? rawFields.status : '';
    const creatorUid = typeof rawFields.createdBy === 'string' ? rawFields.createdBy : '';

    if (organizationId !== 'LHSE' || !departmentId || !currentStatus || !creatorUid) {
      return {
        status: 'INVALID',
        message: `Persisted document ${collection}/${recordId} is missing mandatory workflow metadata`
      };
    }

    const approvedByUids: string[] = Array.isArray(rawFields.approvedByUids)
      ? rawFields.approvedByUids.filter((u): u is string => typeof u === 'string')
      : typeof rawFields.approvedBy === 'string' && rawFields.approvedBy
      ? [rawFields.approvedBy]
      : [];

    const requiredApprovers =
      typeof rawFields.requiredApprovers === 'number' && Number.isFinite(rawFields.requiredApprovers)
        ? Math.max(1, Math.min(5, Math.round(rawFields.requiredApprovers)))
        : 1;

    const version =
      typeof rawFields.version === 'number' && Number.isFinite(rawFields.version) && rawFields.version >= 1
        ? Math.floor(rawFields.version)
        : 1;

    return {
      status: 'FOUND',
      record: {
        collection,
        recordId,
        organizationId,
        departmentId,
        currentStatus,
        creatorUid,
        approvedByUids,
        requiredApprovers,
        version,
        updateTime: docJson.updateTime,
        rawFields
      }
    };
  } catch (err) {
    return {
      status: 'UNAVAILABLE',
      message: err instanceof Error ? err.message : 'Authoritative workflow record lookup failed'
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function loadAuthoritativeDelegation(
  delegationId: string,
  actor: AuthenticatedContext
): Promise<DelegationLoadResult> {
  if (delegationLoaderTestHook) {
    return delegationLoaderTestHook(delegationId, actor);
  }

  if (!SAFE_ID_REGEX.test(delegationId)) {
    return { status: 'INVALID', message: 'Invalid delegation identifier' };
  }

  if (!actor.idToken) {
    return { status: 'FORBIDDEN', message: 'Missing caller token for delegation lookup' };
  }

  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return { status: 'UNAVAILABLE', message: 'Firebase project configuration missing on server' };
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents/workflow_delegations/${encodeURIComponent(delegationId)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${actor.idToken}` },
      signal: controller.signal
    });
    if (res.status === 404) return { status: 'NOT_FOUND' };
    if (res.status === 401 || res.status === 403) {
      return { status: 'FORBIDDEN', message: 'Access denied reading delegation record' };
    }
    if (!res.ok) {
      return { status: 'UNAVAILABLE', message: `Delegation lookup failed (HTTP ${res.status})` };
    }
    const docJson = (await res.json()) as { fields?: Record<string, FirestoreRestValue> };
    const f = decodeFirestoreDocumentFields(docJson.fields);
    const status = f.status;
    if (
      typeof f.delegatorUid !== 'string' ||
      typeof f.delegateUid !== 'string' ||
      typeof f.departmentId !== 'string' ||
      typeof f.startsAt !== 'string' ||
      typeof f.endsAt !== 'string' ||
      (status !== 'ACTIVE' && status !== 'REVOKED' && status !== 'EXPIRED')
    ) {
      return { status: 'INVALID', message: 'Delegation record is malformed' };
    }
    return {
      status: 'FOUND',
      delegation: {
        id: delegationId,
        delegatorUid: f.delegatorUid,
        delegateUid: f.delegateUid,
        departmentId: f.departmentId,
        startsAt: f.startsAt,
        endsAt: f.endsAt,
        status
      }
    };
  } catch (err) {
    return {
      status: 'UNAVAILABLE',
      message: err instanceof Error ? err.message : 'Delegation lookup failed'
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function executeFirestoreAtomicCommit(params: {
  idToken: string;
  writes: Array<Record<string, unknown>>;
}): Promise<{ ok: true } | { ok: false; statusCode: number; code: string; message: string }> {
  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return { ok: false, statusCode: 503, code: 'CONFIG_UNAVAILABLE', message: 'Firebase configuration missing' };
  }
  const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;
  const commitUrl = `https://firestore.googleapis.com/v1/${docBase}:commit`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ writes: params.writes }),
      signal: controller.signal
    });

    if (res.status === 409 || res.status === 400) {
      const txt = await res.text().catch(() => '');
      if (txt.includes('ALREADY_EXISTS') && txt.includes('workflow_idempotency')) {
        return {
          ok: false,
          statusCode: 409,
          code: 'IDEMPOTENCY_ALREADY_COMMITTED',
          message: 'This workflow request with the same Idempotency-Key was already committed'
        };
      }
      if (txt.includes('FAILED_PRECONDITION') || res.status === 409) {
        return {
          ok: false,
          statusCode: 409,
          code: 'VERSION_CONFLICT',
          message: 'Record was modified concurrently by another user; refresh and retry'
        };
      }
      return { ok: false, statusCode: 400, code: 'COMMIT_REJECTED', message: 'Workflow commit rejected' };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        statusCode: 403,
        code: 'FIRESTORE_RULES_DENIED',
        message: 'Firestore security rules denied workflow commit'
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        statusCode: 503,
        code: 'COMMIT_UNAVAILABLE',
        message: `Firestore commit failed (HTTP ${res.status})`
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      statusCode: 503,
      code: 'COMMIT_UNAVAILABLE',
      message: err instanceof Error ? err.message : 'Firestore commit error'
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function commitWorkflowTransitionToFirestore(
  params: WorkflowCommitParams
): Promise<WorkflowCommitResult> {
  if (commitTestHook) {
    return commitTestHook(params);
  }

  if (!params.actor.idToken) {
    return { ok: false, statusCode: 403, code: 'AUTH_TOKEN_REQUIRED', message: 'Missing caller token' };
  }

  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return { ok: false, statusCode: 503, code: 'CONFIG_UNAVAILABLE', message: 'Firebase configuration missing' };
  }

  const nextVersion = params.record.version + 1;
  const auditLogId = `aud-wf-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;
  const targetDocName = `${docBase}/${params.record.collection}/${params.record.recordId}`;
  const auditDocName = `${docBase}/audit_logs/${auditLogId}`;

  const persistedStatus =
    params.record.collection === 'kpi_evaluations' && params.nextStatus === 'APPROVED'
      ? 'FINAL_APPROVED'
      : params.nextStatus;

  const updateFields: Record<string, unknown> = {
    status: persistedStatus,
    updatedAt: params.serverTimestampUtc,
    version: nextVersion
  };
  const fieldPaths = ['status', 'updatedAt', 'version'];

  if (params.record.collection === 'kpi_checkins') {
    updateFields.reviewedBy = params.actor.uid;
    updateFields.reviewedAt = params.serverTimestampUtc;
    fieldPaths.push('reviewedBy', 'reviewedAt');
  } else {
    updateFields.approvedBy = params.actor.uid;
    fieldPaths.push('approvedBy');
  }

  // V3.2.1 (V321-006): Persist multi-approver chain so distinct-approver verification holds across reads
  if (params.nextApprovedByUids && params.nextApprovedByUids.length > 0) {
    updateFields.approvedByUids = params.nextApprovedByUids;
    fieldPaths.push('approvedByUids');
  }

  if (params.reason) {
    updateFields.reviewerNotes = params.reason.trim().slice(0, 500);
    fieldPaths.push('reviewerNotes');
  }

  const auditFields: Record<string, unknown> = {
    id: auditLogId,
    organizationId: 'LHSE',
    departmentId: params.record.departmentId,
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
    actorRole: params.actor.roleTemplate,
    action: `WORKFLOW_${params.module}_${params.action}`,
    resourceType: params.module,
    resourceId: params.record.recordId,
    outcome: 'SUCCESS',
    detail: `${params.record.currentStatus} -> ${persistedStatus} (v${nextVersion})`,
    createdAt: params.serverTimestampUtc,
    createdBy: params.actor.uid
  };

  const writes: Array<Record<string, unknown>> = [
    {
      update: {
        name: targetDocName,
        fields: encodeFirestoreFields(updateFields)
      },
      updateMask: { fieldPaths },
      currentDocument: params.record.updateTime
        ? { updateTime: params.record.updateTime }
        : { exists: true }
    },
    {
      update: {
        name: auditDocName,
        fields: encodeFirestoreFields(auditFields)
      },
      currentDocument: { exists: false }
    }
  ];

  let idempotencyDocId: string | undefined;
  if (params.idempotencyKey) {
    const digest = computeWorkflowIdempotencyDigest({
      actorUid: params.actor.uid,
      module: params.module,
      collection: params.record.collection,
      recordId: params.record.recordId,
      action: params.action,
      expectedVersion: params.expectedVersion,
      reason: params.reason,
      idempotencyKey: params.idempotencyKey
    });
    idempotencyDocId = digest.docId;
    writes.push({
      update: {
        name: `${docBase}/workflow_idempotency/${digest.docId}`,
        fields: encodeFirestoreFields({
          id: digest.docId,
          organizationId: 'LHSE',
          departmentId: params.record.departmentId,
          actorUid: params.actor.uid,
          module: params.module,
          collection: params.record.collection,
          recordId: params.record.recordId,
          action: params.action,
          digest: digest.digestHex,
          requestDigest: digest.digestHex,
          nextStatus: persistedStatus,
          nextVersion,
          auditLogId,
          createdAt: params.serverTimestampUtc,
          createdBy: params.actor.uid
        })
      },
      currentDocument: { exists: false }
    });
  }

  const commitRes = await executeFirestoreAtomicCommit({
    idToken: params.actor.idToken,
    writes
  });
  if (!commitRes.ok) {
    return commitRes;
  }
  return { ok: true, nextVersion, persistedStatus, auditLogId, idempotencyDocId };
}

async function fetchSingleFirestoreDoc(
  collection: string,
  docId: string,
  idToken: string
): Promise<{ status: 'FOUND'; fields: Record<string, unknown>; updateTime?: string } | { status: 'NOT_FOUND' } | { status: 'ERROR'; statusCode: number; message: string }> {
  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return { status: 'ERROR', statusCode: 503, message: 'Firebase configuration missing' };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: controller.signal
    });
    if (res.status === 404) return { status: 'NOT_FOUND' };
    if (res.status === 401 || res.status === 403) {
      return { status: 'ERROR', statusCode: 403, message: `Access denied reading ${collection}/${docId}` };
    }
    if (!res.ok) {
      return { status: 'ERROR', statusCode: 503, message: `Firestore lookup failed for ${collection}/${docId} (HTTP ${res.status})` };
    }
    const json = (await res.json()) as { fields?: Record<string, FirestoreRestValue>; updateTime?: string };
    return {
      status: 'FOUND',
      fields: decodeFirestoreDocumentFields(json.fields),
      updateTime: json.updateTime
    };
  } catch (err) {
    return { status: 'ERROR', statusCode: 503, message: err instanceof Error ? err.message : 'Firestore lookup error' };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * V3.2.1 (V321-002): Authoritative server-side atomic Leave approval/rejection/return commit.
 * For APPROVED transitions, verifies same-year dates, validates leave balance accounting invariant
 * and sufficient remaining days, and commits leave_requests + leave_balances + audit_logs +
 * workflow_idempotency in ONE atomic Firestore `:commit` transaction (coupled with firestore.rules getAfter()).
 */
export async function commitLeaveDecisionToFirestore(
  params: WorkflowCommitParams
): Promise<WorkflowCommitResult> {
  if (leaveCommitTestHook) {
    return leaveCommitTestHook(params);
  }

  const raw = params.record.rawFields;
  const rawEmployeeId = typeof raw.employeeId === 'string' ? raw.employeeId.trim() : '';
  if (
    ['REVIEW', 'APPROVE', 'REJECT', 'RETURN'].includes(params.action) &&
    (params.record.creatorUid === params.actor.uid || (rawEmployeeId && rawEmployeeId === params.actor.uid))
  ) {
    return {
      ok: false,
      statusCode: 403,
      code: 'SELF_APPROVAL_PROHIBITED',
      message: 'Maker-checker violation: no employee may approve, return, or reject their own leave request'
    };
  }
  const startDate = typeof raw.startDate === 'string' ? raw.startDate.trim() : '';
  const endDate = typeof raw.endDate === 'string' ? raw.endDate.trim() : startDate;

  if (!ISO_DATE_RE.test(startDate) || !ISO_DATE_RE.test(endDate) || endDate < startDate) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_LEAVE_DATE_RANGE',
      message: 'Leave request has invalid startDate or endDate'
    };
  }

  const startYear = Number(startDate.slice(0, 4));
  const endYear = Number(endDate.slice(0, 4));
  if (!Number.isInteger(startYear) || startYear < 2020 || startYear > 2100) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_LEAVE_DATE_RANGE',
      message: 'Leave request fiscal year is out of range'
    };
  }
  if (startYear !== endYear) {
    return {
      ok: false,
      statusCode: 400,
      code: 'LEAVE_CROSS_YEAR_POLICY_REQUIRED',
      message: `Cross-year leave requests (${startDate} to ${endDate}) must be split into separate calendar-year requests`
    };
  }

  // Non-APPROVED transitions (REJECTED, RETURNED, CANCELLED, etc.) do not deduct leave balance
  if (params.nextStatus !== 'APPROVED') {
    return commitWorkflowTransitionToFirestore(params);
  }

  const employeeId = typeof raw.employeeId === 'string' ? raw.employeeId.trim() : '';
  const leaveTypeId = typeof raw.leaveTypeId === 'string' ? raw.leaveTypeId.trim() : '';
  const daysRequested = Number(raw.daysRequested);

  if (!employeeId || !leaveTypeId || !Number.isFinite(daysRequested) || daysRequested <= 0) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_DAYS_REQUESTED',
      message: 'Leave request is missing employeeId, leaveTypeId, or valid positive daysRequested'
    };
  }

  const canonicalBalId = `lb-${employeeId}-${leaveTypeId}-${startYear}`
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 120);

  let balSnapshot: LeaveBalanceDocSnapshot;
  let leaveTypeEntitlementDays = 0;

  if (leaveBalanceLoaderTestHook) {
    const loaded = await leaveBalanceLoaderTestHook(canonicalBalId, leaveTypeId, params.actor);
    balSnapshot = loaded.balance;
    leaveTypeEntitlementDays = loaded.leaveTypeEntitlementDays ?? 0;
  } else {
    if (!params.actor.idToken) {
      return { ok: false, statusCode: 403, code: 'AUTH_TOKEN_REQUIRED', message: 'Missing caller token' };
    }
    const balFetch = await fetchSingleFirestoreDoc('leave_balances', canonicalBalId, params.actor.idToken);
    if (balFetch.status === 'ERROR') {
      return { ok: false, statusCode: balFetch.statusCode, code: 'LEAVE_BALANCE_LOOKUP_FAILED', message: balFetch.message };
    }
    if (balFetch.status === 'FOUND') {
      balSnapshot = { exists: true, updateTime: balFetch.updateTime, fields: balFetch.fields };
    } else {
      balSnapshot = { exists: false };
      const ltFetch = await fetchSingleFirestoreDoc('leave_types', leaveTypeId, params.actor.idToken);
      if (ltFetch.status === 'ERROR') {
        return { ok: false, statusCode: ltFetch.statusCode, code: 'LEAVE_TYPE_LOOKUP_FAILED', message: ltFetch.message };
      }
      if (ltFetch.status === 'FOUND') {
        leaveTypeEntitlementDays = Number(ltFetch.fields.annualEntitlementDays ?? 0);
      }
    }
  }

  const existingBal = balSnapshot.exists ? balSnapshot.fields || {} : null;
  if (existingBal && existingBal.year !== undefined && Number(existingBal.year) !== startYear) {
    return {
      ok: false,
      statusCode: 409,
      code: 'LEAVE_BALANCE_YEAR_MISMATCH',
      message: `Leave balance year (${existingBal.year}) does not match leave request year (${startYear})`
    };
  }

  const openingBalance = Number(existingBal?.openingBalance ?? leaveTypeEntitlementDays);
  const accrued = Number(existingBal?.accrued ?? 0);
  const currentUsed = Number(existingBal?.used ?? 0);
  const currentRemaining = Number(
    existingBal?.remaining !== undefined ? existingBal.remaining : openingBalance + accrued - currentUsed
  );

  if (
    !Number.isFinite(openingBalance) ||
    !Number.isFinite(accrued) ||
    !Number.isFinite(currentUsed) ||
    !Number.isFinite(currentRemaining) ||
    openingBalance < 0 ||
    accrued < 0 ||
    currentUsed < 0 ||
    currentRemaining < 0
  ) {
    return {
      ok: false,
      statusCode: 409,
      code: 'LEAVE_BALANCE_INTEGRITY_ERROR',
      message: 'Leave balance contains invalid negative or non-finite values'
    };
  }

  const expectedRemaining = Number((openingBalance + accrued - currentUsed).toFixed(2));
  if (Math.abs(expectedRemaining - currentRemaining) > 0.01) {
    return {
      ok: false,
      statusCode: 409,
      code: 'LEAVE_BALANCE_INTEGRITY_ERROR',
      message: `Leave balance invariant failed: opening(${openingBalance}) + accrued(${accrued}) - used(${currentUsed}) != remaining(${currentRemaining})`
    };
  }

  if (currentRemaining < daysRequested) {
    return {
      ok: false,
      statusCode: 409,
      code: 'INSUFFICIENT_LEAVE_BALANCE',
      message: `Insufficient leave balance (${currentRemaining}d available < ${daysRequested}d requested)`,
      availableDays: currentRemaining,
      requestedDays: daysRequested
    };
  }

  const nextUsed = Number((currentUsed + daysRequested).toFixed(2));
  const nextRemaining = Math.max(0, Number((openingBalance + accrued - nextUsed).toFixed(2)));
  const nextBalVersion = (Number(existingBal?.version ?? 0) || 0) + 1;
  const nextReqVersion = params.record.version + 1;
  const auditLogId = `aud-lr-${params.record.recordId}-v${nextReqVersion}-${crypto.randomBytes(3).toString('hex')}`
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 120);

  // If a commitTestHook was supplied in unit tests, allow tests to observe the validated atomic leave commit
  if (commitTestHook) {
    const hooked = await commitTestHook(params);
    if (!hooked.ok) return hooked;
    return {
      ...hooked,
      balanceDocId: canonicalBalId,
      remainingDays: nextRemaining
    };
  }

  if (!params.actor.idToken) {
    return { ok: false, statusCode: 403, code: 'AUTH_TOKEN_REQUIRED', message: 'Missing caller token' };
  }
  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return { ok: false, statusCode: 503, code: 'CONFIG_UNAVAILABLE', message: 'Firebase configuration missing' };
  }
  const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;

  const reqUpdateFields: Record<string, unknown> = {
    status: 'APPROVED',
    approvedBy: params.actor.uid,
    balanceDocId: canonicalBalId,
    updatedAt: params.serverTimestampUtc,
    version: nextReqVersion
  };
  const reqFieldPaths = ['status', 'approvedBy', 'balanceDocId', 'updatedAt', 'version'];
  if (params.nextApprovedByUids && params.nextApprovedByUids.length > 0) {
    reqUpdateFields.approvedByUids = params.nextApprovedByUids;
    reqFieldPaths.push('approvedByUids');
  }
  if (params.reason) {
    reqUpdateFields.reviewerNotes = params.reason.trim().slice(0, 500);
    reqFieldPaths.push('reviewerNotes');
  }

  const balanceWrite: Record<string, unknown> = balSnapshot.exists
    ? {
        update: {
          name: `${docBase}/leave_balances/${canonicalBalId}`,
          fields: encodeFirestoreFields({
            used: nextUsed,
            remaining: nextRemaining,
            lastLeaveRequestId: params.record.recordId,
            updatedAt: params.serverTimestampUtc,
            version: nextBalVersion
          })
        },
        updateMask: {
          fieldPaths: ['used', 'remaining', 'lastLeaveRequestId', 'updatedAt', 'version']
        },
        currentDocument: balSnapshot.updateTime
          ? { updateTime: balSnapshot.updateTime }
          : { exists: true }
      }
    : {
        update: {
          name: `${docBase}/leave_balances/${canonicalBalId}`,
          fields: encodeFirestoreFields({
            id: canonicalBalId,
            organizationId: 'LHSE',
            departmentId: params.record.departmentId,
            employeeId,
            leaveTypeId,
            year: startYear,
            openingBalance,
            accrued,
            used: nextUsed,
            remaining: nextRemaining,
            lastLeaveRequestId: params.record.recordId,
            createdAt: params.serverTimestampUtc,
            updatedAt: params.serverTimestampUtc,
            createdBy: params.actor.uid,
            version: 1
          })
        },
        currentDocument: { exists: false }
      };

  const writes: Array<Record<string, unknown>> = [
    {
      update: {
        name: `${docBase}/leave_requests/${params.record.recordId}`,
        fields: encodeFirestoreFields(reqUpdateFields)
      },
      updateMask: { fieldPaths: reqFieldPaths },
      currentDocument: params.record.updateTime
        ? { updateTime: params.record.updateTime }
        : { exists: true }
    },
    balanceWrite,
    {
      update: {
        name: `${docBase}/audit_logs/${auditLogId}`,
        fields: encodeFirestoreFields({
          id: auditLogId,
          organizationId: 'LHSE',
          departmentId: params.record.departmentId,
          actorUid: params.actor.uid,
          actorEmail: params.actor.email,
          actorRole: params.actor.roleTemplate,
          action: 'LEAVE_APPROVED',
          resourceType: 'LEAVE_REQUEST',
          resourceId: params.record.recordId,
          outcome: 'SUCCESS',
          detail: `${daysRequested}d (${startDate} -> ${endDate}, FY${startYear}, bal=${nextRemaining}d, v${nextReqVersion})`,
          createdAt: params.serverTimestampUtc,
          createdBy: params.actor.uid
        })
      },
      currentDocument: { exists: false }
    }
  ];

  let idempotencyDocId: string | undefined;
  if (params.idempotencyKey) {
    const digest = computeWorkflowIdempotencyDigest({
      actorUid: params.actor.uid,
      module: 'LEAVE',
      collection: 'leave_requests',
      recordId: params.record.recordId,
      action: params.action,
      expectedVersion: params.expectedVersion,
      reason: params.reason,
      idempotencyKey: params.idempotencyKey
    });
    idempotencyDocId = digest.docId;
    writes.push({
      update: {
        name: `${docBase}/workflow_idempotency/${digest.docId}`,
        fields: encodeFirestoreFields({
          id: digest.docId,
          organizationId: 'LHSE',
          departmentId: params.record.departmentId,
          actorUid: params.actor.uid,
          module: 'LEAVE',
          collection: 'leave_requests',
          recordId: params.record.recordId,
          action: params.action,
          digest: digest.digestHex,
          requestDigest: digest.digestHex,
          nextStatus: 'APPROVED',
          nextVersion: nextReqVersion,
          auditLogId,
          balanceDocId: canonicalBalId,
          remainingDays: nextRemaining,
          createdAt: params.serverTimestampUtc,
          createdBy: params.actor.uid
        })
      },
      currentDocument: { exists: false }
    });
  }

  const commitRes = await executeFirestoreAtomicCommit({
    idToken: params.actor.idToken,
    writes
  });
  if (!commitRes.ok) {
    return commitRes;
  }

  return {
    ok: true,
    nextVersion: nextReqVersion,
    auditLogId,
    balanceDocId: canonicalBalId,
    remainingDays: nextRemaining,
    idempotencyDocId
  };
}
