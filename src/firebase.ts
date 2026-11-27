import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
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

interface FirebaseAppletConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

const optionalAppletConfigs = import.meta.glob<{ default?: FirebaseAppletConfig }>(
  '/firebase-applet-config.json',
  { eager: true }
);

function resolveFirebaseConfig(): FirebaseAppletConfig | null {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const envAppId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();

  if (envApiKey && envProjectId && envAppId) {
    return {
      apiKey: envApiKey,
      authDomain:
        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim(),
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim(),
      appId: envAppId,
      firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID?.trim() || undefined,
    };
  }

  const fileModule = optionalAppletConfigs['/firebase-applet-config.json'];
  const fileConfig = fileModule?.default ?? (fileModule as unknown as FirebaseAppletConfig | undefined);
  if (
    fileConfig?.apiKey &&
    fileConfig?.projectId &&
    fileConfig?.appId &&
    !fileConfig.projectId.includes('remixed-project-id') &&
    !fileConfig.projectId.startsWith('your-') &&
    !fileConfig.apiKey.startsWith('MY_') &&
    !fileConfig.apiKey.startsWith('YOUR_')
  ) {
    return fileConfig;
  }

  return null;
}

const resolvedConfig = resolveFirebaseConfig();

export const isFirebaseConfigured = Boolean(resolvedConfig);

let app: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (resolvedConfig) {
  app = initializeApp(resolvedConfig);
  try {
    firestoreInstance = initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      resolvedConfig.firestoreDatabaseId
    );
  } catch {
    firestoreInstance = resolvedConfig.firestoreDatabaseId
      ? getFirestore(app, resolvedConfig.firestoreDatabaseId)
      : getFirestore(app);
  }
  authInstance = getAuth(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
}

export const db: Firestore | null = firestoreInstance;
export const auth: Auth | null = authInstance;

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = authInstance?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirestoreQuotaError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  if (code === 'resource-exhausted' || code === 'firestore/resource-exhausted') {
    return true;
  }
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('resource-exhausted') ||
    (msg.includes('quota') && (msg.includes('exceeded') || msg.includes('limit')))
  );
}

export function isFirestoreIndexError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'failed-precondition' ||
    code === 'firestore/failed-precondition' ||
    msg.includes('requires an index')
  );
}

export function extractFirestoreIndexUrl(error: unknown): string | null {
  const msg = error instanceof Error ? error.message : String(error || '');
  const match = msg.match(/https:\/\/console\.firebase\.google\.com\/[^\s"')]+/i);
  return match ? match[0] : null;
}

export function getFirestoreQuotaUpgradeUrl(): string | null {
  const projectId = resolvedConfig?.projectId?.trim();
  if (!projectId) return null;
  const databaseId = resolvedConfig?.firestoreDatabaseId?.trim() || '(default)';
  return `https://console.firebase.google.com/project/${encodeURIComponent(
    projectId
  )}/firestore/databases/${encodeURIComponent(databaseId)}/data?openUpgradeDialog=true`;
}

export function formatCloudSyncErrorMessage(
  error: unknown,
  fallback: string,
  quotaGuardEnabled = false
): string {
  if (quotaGuardEnabled && isFirestoreQuotaError(error)) {
    return 'Software-Limit-Wächter aktiv: Hintergrund-Syncs sind vorübergehend pausiert – Matrixel arbeitet im Local-First-Modus weiter.';
  }
  if (isFirestoreIndexError(error)) {
    const url = extractFirestoreIndexUrl(error);
    return url
      ? `Für die sparsame Delta-Sync-Abfrage fehlt noch ein Firestore-Index. Öffne den Link aus der Browser-Konsole, um ihn einmalig anzulegen: ${url}`
      : 'Für die sparsame Delta-Sync-Abfrage fehlt noch ein Firestore-Index (ownerId + conversationId + createdAt).';
  }
  if (error instanceof Error && error.message && !error.message.startsWith('{')) {
    return error.message;
  }
  return fallback;
}

export class GoogleSignInError extends Error {
  code?: string;
  userCancelled?: boolean;
  constructor(message: string, code?: string, userCancelled = false) {
    super(message);
    this.name = 'GoogleSignInError';
    this.code = code;
    this.userCancelled = userCancelled;
  }
}

export async function signInWithGoogle(): Promise<User> {
  if (!authInstance || !googleProvider) {
    throw new GoogleSignInError(
      'Cloud-Sync (Firebase) ist in dieser Installation nicht konfiguriert. Chats werden lokal gespeichert.',
      'auth/not-configured'
    );
  }
  const startedAt = Date.now();
  try {
    const cred = await signInWithPopup(authInstance, googleProvider);
    return cred.user;
  } catch (err: unknown) {
    const elapsedMs = Date.now() - startedAt;
    const code =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';

    if (code === 'auth/popup-closed-by-user') {
      if (elapsedMs < 2500) {
        throw new GoogleSignInError(
          `Das Anmeldefenster hat sich sofort wieder geschlossen (${code}). Häufige Ursachen: Aufruf über 127.0.0.1/IP statt http://localhost:3000, strenger Browser-Tracking-Schutz (z. B. Firefox/Brave) oder fehlende Domain-Freigabe für ${origin} in Firebase.`,
          code,
          false
        );
      }
      throw new GoogleSignInError('Anmeldung abgebrochen.', code, true);
    }

    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      throw new GoogleSignInError(
        host === 'localhost'
          ? `„localhost“ ist in diesem Firebase-Projekt noch nicht als autorisierte Domain freigegeben (${code}). Füge „localhost“ in der Firebase Console unter Authentication → Einstellungen → Autorisierte Domains hinzu – oder nutze Matrixel einfach lokal ohne Google-Anmeldung.`
          : `Diese Adresse (${origin}) ist im Firebase-Projekt nicht für die Google-Anmeldung freigegeben (${code}). Öffne Matrixel lokal über http://localhost:3000 oder füge die Domain in der Firebase Console unter Authentication → Einstellungen → Autorisierte Domains hinzu.`,
        code
      );
    }

    if (code === 'auth/operation-not-allowed') {
      throw new GoogleSignInError(
        `Google-Anmeldung ist im Firebase-Projekt nicht aktiviert (${code}).`,
        code
      );
    }

    if (code === 'auth/popup-blocked') {
      throw new GoogleSignInError(
        `Das Anmeldefenster wurde vom Browser blockiert (${code}). Bitte Popups für diese Seite erlauben.`,
        code
      );
    }

    if (code === 'auth/network-request-failed') {
      throw new GoogleSignInError(
        `Netzwerkfehler bei der Anmeldung (${code}). Prüfe Internetverbindung oder ob ein Adblocker/Tracking-Schutz Firebase blockiert.`,
        code
      );
    }

    if (code === 'auth/cancelled-popup-request') {
      throw new GoogleSignInError('Anmeldung wurde durch eine neue Anfrage ersetzt.', code, true);
    }

    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new GoogleSignInError(
      code
        ? `Google-Anmeldung fehlgeschlagen (${code}). Falls du Matrixel lokal nutzt, prüfe http://localhost:3000, Tracking-Schutz im Browser oder ein eigenes Firebase-Projekt.`
        : `Google-Anmeldung fehlgeschlagen: ${rawMsg}`,
      code || undefined
    );
  }
}

function extractFirebaseAuthCode(err: unknown): string {
  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code?: unknown }).code === 'string'
  ) {
    return (err as { code: string }).code;
  }
  return '';
}

function mapEmailAuthError(err: unknown, context: 'login' | 'register' | 'reset' | 'verify' | 'link'): string {
  const code = extractFirebaseAuthCode(err);

  switch (code) {
    case 'auth/invalid-email':
      return 'Bitte gib eine gültige E-Mail-Adresse ein.';
    case 'auth/missing-password':
      return 'Bitte gib ein Passwort ein.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-Mail-Adresse oder Passwort ist falsch. Falls dieses Konto bisher nur per Google am PC genutzt wurde, nutze „Passwort vergessen?“ oder verknüpfe am PC in den Einstellungen ein Passwort.';
    case 'auth/email-already-in-use':
      return 'Für diese E-Mail-Adresse existiert bereits ein Konto. Wechsle auf „Anmelden“ – oder nutze „Passwort vergessen?“, falls du dich bisher nur per Google angemeldet hast.';
    case 'auth/weak-password':
      return 'Das Passwort ist zu schwach. Bitte wähle mindestens 6 Zeichen.';
    case 'auth/operation-not-allowed':
      return 'E-Mail/Passwort-Anmeldung ist in der Firebase-Konsole noch nicht aktiviert (Firebase Console → Authentication → Sign-in method → E-Mail/Passwort aktivieren).';
    case 'auth/too-many-requests':
      return 'Zu viele Versuche in kurzer Zeit. Bitte warte kurz oder nutze „Passwort vergessen?“.';
    case 'auth/user-disabled':
      return 'Dieses Konto wurde in Firebase deaktiviert.';
    case 'auth/network-request-failed':
      return 'Netzwerkfehler bei der Anmeldung. Bitte Internetverbindung prüfen.';
    case 'auth/requires-recent-login':
      return 'Aus Sicherheitsgründen bitte kurz abmelden, erneut anmelden und dann das Passwort festlegen.';
    case 'auth/provider-already-linked':
      return 'Für dieses Konto ist bereits ein E-Mail/Passwort-Login verknüpft.';
    case 'auth/credential-already-in-use':
      return 'Diese Anmeldedaten sind bereits mit einem anderen Konto verknüpft.';
    default: {
      const raw = err instanceof Error ? err.message : String(err);
      if (context === 'reset') {
        return code
          ? `Passwort-Reset fehlgeschlagen (${code}).`
          : `Passwort-Reset fehlgeschlagen: ${raw}`;
      }
      if (context === 'verify') {
        return code
          ? `Bestätigungs-E-Mail konnte nicht gesendet werden (${code}).`
          : `Bestätigungs-E-Mail konnte nicht gesendet werden: ${raw}`;
      }
      if (context === 'link') {
        return code
          ? `Passwort konnte nicht verknüpft werden (${code}).`
          : `Passwort konnte nicht verknüpft werden: ${raw}`;
      }
      return code ? `Anmeldung fehlgeschlagen (${code}).` : `Anmeldung fehlgeschlagen: ${raw}`;
    }
  }
}

export async function signInWithEmailPassword(email: string, password: string): Promise<User> {
  if (!authInstance) {
    throw new Error(
      'Cloud-Sync (Firebase) ist in dieser Installation nicht konfiguriert. Chats werden lokal gespeichert.'
    );
  }
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('Bitte gib deine E-Mail-Adresse ein.');
  }
  if (!password) {
    throw new Error('Bitte gib dein Passwort ein.');
  }
  try {
    const cred = await signInWithEmailAndPassword(authInstance, cleanEmail, password);
    return cred.user;
  } catch (err: unknown) {
    throw new Error(mapEmailAuthError(err, 'login'));
  }
}

export async function registerWithEmailPassword(
  email: string,
  password: string
): Promise<{ user: User; verificationSent: boolean }> {
  if (!authInstance) {
    throw new Error(
      'Cloud-Sync (Firebase) ist in dieser Installation nicht konfiguriert. Chats werden lokal gespeichert.'
    );
  }
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('Bitte gib deine E-Mail-Adresse ein.');
  }
  if (password.length < 6) {
    throw new Error('Bitte wähle ein Passwort mit mindestens 6 Zeichen.');
  }
  try {
    const cred = await createUserWithEmailAndPassword(authInstance, cleanEmail, password);
    let verificationSent = false;
    if (!cred.user.emailVerified) {
      try {
        await sendEmailVerification(cred.user);
        verificationSent = true;
      } catch {
        verificationSent = false;
      }
    }
    return { user: cred.user, verificationSent };
  } catch (err: unknown) {
    throw new Error(mapEmailAuthError(err, 'register'));
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (!authInstance) {
    throw new Error('Cloud-Sync (Firebase) ist in dieser Installation nicht konfiguriert.');
  }
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('Bitte gib zuerst deine E-Mail-Adresse ein.');
  }
  try {
    await sendPasswordResetEmail(authInstance, cleanEmail);
  } catch (err: unknown) {
    throw new Error(mapEmailAuthError(err, 'reset'));
  }
}

export async function resendVerificationEmail(): Promise<void> {
  if (!authInstance?.currentUser) {
    throw new Error('Bitte melde dich zuerst an.');
  }
  try {
    await sendEmailVerification(authInstance.currentUser);
  } catch (err: unknown) {
    throw new Error(mapEmailAuthError(err, 'verify'));
  }
}

export async function refreshCurrentUserAuth(): Promise<{
  user: User | null;
  emailVerified: boolean;
}> {
  if (!authInstance?.currentUser) {
    return { user: null, emailVerified: false };
  }
  await authInstance.currentUser.reload();
  await authInstance.currentUser.getIdToken(true);
  return {
    user: authInstance.currentUser,
    emailVerified: Boolean(authInstance.currentUser.emailVerified),
  };
}

export async function linkPasswordToCurrentUser(password: string): Promise<void> {
  const user = authInstance?.currentUser;
  if (!user || !user.email) {
    throw new Error('Kein angemeldetes Konto mit E-Mail-Adresse gefunden.');
  }
  if (password.length < 6) {
    throw new Error('Bitte wähle ein Passwort mit mindestens 6 Zeichen.');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, password);
    await linkWithCredential(user, credential);
  } catch (err: unknown) {
    throw new Error(mapEmailAuthError(err, 'link'));
  }
}

export async function signOutFromCloud(): Promise<void> {
  if (!authInstance) return;
  await signOut(authInstance);
}

export async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = authInstance?.currentUser;
  if (!currentUser) return {};
  try {
    const token = await currentUser.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function testConnection() {
  if (!firestoreInstance) return;
  try {
    await getDocFromServer(doc(firestoreInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
