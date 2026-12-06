import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const firebaseApp = initializeApp(firebaseConfig);
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

function initOfflineFirestore(): Firestore {
  try {
    return initializeFirestore(
      firebaseApp,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    // Fallback if Firestore was already initialized or IndexedDB is unavailable
    return getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = initOfflineFirestore();
export const auth = getAuth(firebaseApp);

if (typeof window !== 'undefined') {
  console.info(
    `[Firebase] projectId=${FIREBASE_PROJECT_ID} databaseId=${FIREBASE_DATABASE_ID || '(default)'}`,
  );
}

// Keep users signed in across browser restarts
setPersistence(auth, browserLocalPersistence).catch(() => {});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  errorCode: string | null;
  operationType: OperationType;
  path: string | null;
  fields?: string[];
  projectId: string;
  databaseId: string;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

function extractFirestoreErrorCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) return code.trim();
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'permission-denied';
  }
  if (lower.includes('unauthenticated')) return 'unauthenticated';
  if (lower.includes('resource-exhausted')) return 'resource-exhausted';
  if (lower.includes('invalid-argument')) return 'invalid-argument';
  if (lower.includes('not-found')) return 'not-found';
  if (lower.includes('unavailable')) return 'unavailable';
  return null;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  fields?: string[],
): never {
  const errorCode = extractFirestoreErrorCode(error);
  const errorMessage = error instanceof Error ? error.message : String(error);
  const cleanFields = fields && fields.length > 0 ? fields.slice(0, 80) : undefined;
  const errInfo: FirestoreErrorInfo = {
    error: errorMessage,
    errorCode,
    projectId: FIREBASE_PROJECT_ID,
    databaseId: FIREBASE_DATABASE_ID || '(default)',
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
    ...(cleanFields ? { fields: cleanFields } : {}),
  };
  console.error(
    `[Firestore ${operationType} failed] code=${errorCode ?? 'unknown'} path=${path ?? 'unknown'} fields=[${(cleanFields ?? []).join(', ')}] project=${errInfo.projectId} db=${errInfo.databaseId} message=${errorMessage}`,
  );
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration — client reported offline.');
    }
  }
}
