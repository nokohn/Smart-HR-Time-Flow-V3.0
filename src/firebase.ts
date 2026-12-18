import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export type FirestoreConnectionStatus =
  | 'HEALTHY'
  | 'ACCESS_DENIED'
  | 'NOT_CONFIGURED'
  | 'UNAVAILABLE';

export interface FirestoreConnectionResult {
  connected: boolean;
  status: FirestoreConnectionStatus;
  code?: string;
  message?: string;
}

export interface FirestoreErrorInfo {
  error: string;
  code?: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerIds?: string[];
  };
}

function sanitizeClientErrorMessage(raw: string): string {
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, '[REDACTED_TOKEN]')
    .slice(0, 300);
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  const errObj = error as { code?: string; message?: string } | null;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: sanitizeClientErrorMessage(rawMessage),
    code: typeof errObj?.code === 'string' ? errObj.code : undefined,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerIds:
        auth.currentUser?.providerData
          ?.map((provider) => provider.providerId)
          .filter(Boolean) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function classifyFirestoreConnectionError(error: unknown): FirestoreConnectionResult {
  const errObj = error as { code?: string; message?: string } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code.toLowerCase() : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  const lowerMsg = msg.toLowerCase();

  if (
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    lowerMsg.includes('missing or insufficient permissions') ||
    lowerMsg.includes('permission-denied')
  ) {
    return {
      connected: false,
      status: 'ACCESS_DENIED',
      code: code || 'permission-denied',
      message:
        'Firestore access denied for this session. Verify your account status and security rules.'
    };
  }

  if (
    code === 'failed-precondition' ||
    code === 'invalid-argument' ||
    code === 'not-found' ||
    lowerMsg.includes('database') && lowerMsg.includes('not found')
  ) {
    return {
      connected: false,
      status: 'NOT_CONFIGURED',
      code: code || 'not-configured',
      message:
        'Named Firestore database configuration is incomplete or unavailable. Verify firebase-applet-config.json.'
    };
  }

  return {
    connected: false,
    status: 'UNAVAILABLE',
    code: code || 'unavailable',
    message:
      lowerMsg.includes('the client is offline')
        ? 'Firebase client is offline. Please verify network access and firebase-applet-config.json.'
        : 'Unable to reach Firestore server right now. Please check network connectivity and retry.'
  };
}

export async function testFirestoreConnection(): Promise<FirestoreConnectionResult> {
  const projectId = (firebaseConfig?.projectId || '').trim();
  const databaseId = (firebaseConfig?.firestoreDatabaseId || '').trim();
  if (
    !projectId ||
    projectId === 'remixed-project-id' ||
    !databaseId ||
    databaseId === 'remixed-firestore-database-id'
  ) {
    return {
      connected: false,
      status: 'NOT_CONFIGURED',
      code: 'NOT_CONFIGURED',
      message: 'Firebase project or named Firestore database is not configured.'
    };
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { connected: true, status: 'HEALTHY' };
  } catch (error) {
    return classifyFirestoreConnectionError(error);
  }
}
