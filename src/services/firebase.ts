import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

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
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let activeApp: FirebaseApp | null = null;
let activeAuth: Auth | null = null;
let activeDb: Firestore | null = null;
let isSecondaryTabSession = false;

const TAB_ID_KEY = 'stare_duel_tab_id';
const TAB_SESSION_MODE_KEY = 'stare_duel_tab_session_mode';

function getOrCreateTabId(): string {
  try {
    let id = window.sessionStorage.getItem(TAB_ID_KEY);
    if (!id) {
      id = Math.random().toString(36).slice(2, 10);
      window.sessionStorage.setItem(TAB_ID_KEY, id);
    }
    return id;
  } catch {
    return Math.random().toString(36).slice(2, 10);
  }
}

/**
 * Detects whether another browser tab already holds the primary persistent
 * Firebase Auth session so opening two tabs in the same browser automatically
 * gives Tab 2 an isolated anonymous UID for local 2-tab matchmaking.
 */
async function detectMultiTabSession(): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('rival') === '1') {
      window.sessionStorage.setItem(TAB_SESSION_MODE_KEY, 'rival');
      return true;
    }

    const existingMode = window.sessionStorage.getItem(TAB_SESSION_MODE_KEY);
    if (existingMode === 'rival') return true;
    if (existingMode === 'primary') return false;

    if (typeof BroadcastChannel === 'undefined') {
      return false;
    }

    const channel = new BroadcastChannel('stare_duel_auth_channel');
    const tabId = getOrCreateTabId();

    const anotherTabExists = await new Promise<boolean>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          channel.close();
          resolve(false);
        }
      }, 120);

      channel.onmessage = (event) => {
        if (!settled && event.data?.type === 'I_AM_PRIMARY' && event.data?.tabId !== tabId) {
          settled = true;
          window.clearTimeout(timer);
          channel.close();
          resolve(true);
        }
      };

      channel.postMessage({ type: 'WHO_IS_PRIMARY', tabId });
    });

    if (anotherTabExists) {
      window.sessionStorage.setItem(TAB_SESSION_MODE_KEY, 'rival');
      return true;
    }

    window.sessionStorage.setItem(TAB_SESSION_MODE_KEY, 'primary');
    return false;
  } catch {
    return false;
  }
}

function registerPrimaryResponder(tabId: string): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const responder = new BroadcastChannel('stare_duel_auth_channel');
    responder.onmessage = (event) => {
      if (event.data?.type === 'WHO_IS_PRIMARY' && event.data?.tabId !== tabId) {
        responder.postMessage({ type: 'I_AM_PRIMARY', tabId });
      }
    };
  } catch {
    // Ignore if BroadcastChannel unavailable
  }
}

export async function initFirebaseClients(): Promise<{
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  isRivalTab: boolean;
}> {
  if (activeApp && activeAuth && activeDb) {
    return { app: activeApp, auth: activeAuth, db: activeDb, isRivalTab: isSecondaryTabSession };
  }

  const tabId = getOrCreateTabId();
  isSecondaryTabSession = await detectMultiTabSession();

  if (isSecondaryTabSession) {
    activeApp = initializeApp(firebaseConfig, `stare-duel-rival-${tabId}`);
    activeAuth = getAuth(activeApp);
    await setPersistence(activeAuth, browserSessionPersistence);
  } else {
    activeApp = initializeApp(firebaseConfig);
    activeAuth = getAuth(activeApp);
    await setPersistence(activeAuth, indexedDBLocalPersistence);
    registerPrimaryResponder(tabId);
  }

  // CRITICAL: Explicitly pass firestoreDatabaseId from firebase-applet-config.json
  activeDb = getFirestore(activeApp, firebaseConfig.firestoreDatabaseId);

  // Startup connection validation per Firebase integration guidelines
  void testConnection(activeDb);

  return { app: activeApp, auth: activeAuth, db: activeDb, isRivalTab: isSecondaryTabSession };
}

export function getFirebaseAuth(): Auth {
  if (!activeAuth) {
    throw new Error('Firebase Auth accessed before initialization.');
  }
  return activeAuth;
}

export function getFirebaseDb(): Firestore {
  if (!activeDb) {
    throw new Error('Firestore accessed before initialization.');
  }
  return activeDb;
}

export function getFirebaseProjectId(): string {
  return firebaseConfig.projectId;
}

async function testConnection(db: Firestore): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = activeAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface AuthBootstrapResult {
  user: User | null;
  anonymousAuthBlocked: boolean;
  errorMessage: string | null;
  isRivalTab: boolean;
}

export async function ensureSignedInUser(): Promise<AuthBootstrapResult> {
  const { auth, isRivalTab } = await initFirebaseClients();

  const existingUser = await new Promise<User | null>((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user);
    });
  });

  if (existingUser) {
    return {
      user: existingUser,
      anonymousAuthBlocked: false,
      errorMessage: null,
      isRivalTab,
    };
  }

  try {
    const cred = await signInAnonymously(auth);
    return {
      user: cred.user,
      anonymousAuthBlocked: false,
      errorMessage: null,
      isRivalTab,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    const isBlocked =
      code === 'auth/operation-not-allowed' ||
      code === 'auth/admin-restricted-operation';

    return {
      user: null,
      anonymousAuthBlocked: isBlocked,
      errorMessage: err instanceof Error ? err.message : 'Authentication failed.',
      isRivalTab,
    };
  }
}

export async function signInWithGoogleFallback(): Promise<User> {
  const { auth } = await initFirebaseClients();
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function switchToFreshRivalIdentity(): Promise<User> {
  const { auth } = await initFirebaseClients();
  try {
    window.sessionStorage.setItem(TAB_SESSION_MODE_KEY, 'rival');
  } catch {
    // ignore storage errors
  }
  await signOut(auth);
  const cred = await signInAnonymously(auth);
  return cred.user;
}
