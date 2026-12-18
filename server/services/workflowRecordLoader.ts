import crypto from 'crypto';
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
  | { ok: true; nextVersion: number; auditLogId: string }
  | { ok: false; statusCode: number; code: string; message: string };

const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;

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

type CommitHook = (params: {
  record: AuthoritativeWorkflowRecord;
  module: WorkflowModule;
  action: string;
  nextStatus: string;
  actor: AuthenticatedContext;
  serverTimestampUtc: string;
  reason?: string;
  nextApprovedByUids?: string[];
}) => Promise<WorkflowCommitResult>;

let recordLoaderTestHook: RecordLoaderHook | null = null;
let delegationLoaderTestHook: DelegationLoaderHook | null = null;
let commitTestHook: CommitHook | null = null;

function assertTestRuntime(): void {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    throw new Error('Workflow record loader test hooks are strictly disabled outside test environments');
  }
}

export function setWorkflowRecordLoaderTestHooks(hooks: {
  loadRecord?: RecordLoaderHook | null;
  loadDelegation?: DelegationLoaderHook | null;
  commitTransition?: CommitHook | null;
}): void {
  assertTestRuntime();
  if ('loadRecord' in hooks) recordLoaderTestHook = hooks.loadRecord ?? null;
  if ('loadDelegation' in hooks) delegationLoaderTestHook = hooks.loadDelegation ?? null;
  if ('commitTransition' in hooks) commitTestHook = hooks.commitTransition ?? null;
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

export async function commitWorkflowTransitionToFirestore(params: {
  record: AuthoritativeWorkflowRecord;
  module: WorkflowModule;
  action: string;
  nextStatus: string;
  actor: AuthenticatedContext;
  serverTimestampUtc: string;
  reason?: string;
  nextApprovedByUids?: string[];
}): Promise<WorkflowCommitResult> {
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

  const updateFields: Record<string, unknown> = {
    status: params.nextStatus,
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
    detail: `${params.record.currentStatus} -> ${params.nextStatus} (v${nextVersion})`,
    createdAt: params.serverTimestampUtc,
    createdBy: params.actor.uid
  };

  const commitBody = {
    writes: [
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
    ]
  };

  const commitUrl = `https://firestore.googleapis.com/v1/${docBase}:commit`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.actor.idToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(commitBody),
      signal: controller.signal
    });

    if (res.status === 409 || res.status === 400) {
      const txt = await res.text().catch(() => '');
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
    return { ok: true, nextVersion, auditLogId };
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
