import { defaultChatSyncProviderRouter } from './services/syncProviders/ChatSyncProviderRouter';
import { createClient, type SupabaseClient, type User as SupabaseAuthUser } from '@supabase/supabase-js';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { isNativeApp } from './services/secureKeyStore';
import type { CloudUser } from './types/chat';

export const SUPABASE_URL_STORAGE_KEY = 'matrixel_supabase_url';
export const SUPABASE_ANON_KEY_STORAGE_KEY = 'matrixel_supabase_anon_key';
export const SUPABASE_ROOM_ID_STORAGE_KEY = 'matrixel_supabase_room_id';
export const SUPABASE_EMAIL_STORAGE_KEY = 'matrixel_supabase_email';

export const SUPABASE_SETUP_SQL = `-- 1. Tabellen anlegen
CREATE TABLE IF NOT EXISTS public.conversations (
  id text PRIMARY KEY,
  owner_id text,
  title text,
  model text,
  updated_at bigint,
  memory_state jsonb,
  data jsonb
);

CREATE TABLE IF NOT EXISTS public.messages (
  id text PRIMARY KEY,
  conversation_id text,
  owner_id text,
  role text,
  content text,
  timestamp bigint,
  sender_name text,
  sender_avatar text,
  model_name text,
  data jsonb
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON public.messages(conversation_id);

-- 2. Grund-Rechte für die API-Rollen freigeben (behebt Fehler 42501)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.conversations TO anon, authenticated;
GRANT ALL ON TABLE public.messages TO anon, authenticated;

-- 3. Row Level Security (RLS) & Richtlinien
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Matrixel Conversations Access" ON public.conversations;
DROP POLICY IF EXISTS "Matrixel Messages Access" ON public.messages;

CREATE POLICY "Matrixel Conversations Access"
  ON public.conversations FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Matrixel Messages Access"
  ON public.messages FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- 4. Echtzeit-Funk (Realtime) idempotent aktivieren
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'conversations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END $$;`;

let serverConfigCache: { supabaseUrl: string; supabaseAnonKey: string } = {
  supabaseUrl: '',
  supabaseAnonKey: '',
};
let serverConfigLoaded = false;
let serverConfigPromise: Promise<void> | null = null;

let cachedClientUrl = '';
let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

const configListeners = new Set<() => void>();

function notifySupabaseConfigChanged() {
  for (const listener of configListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeSupabaseConfigChange(listener: () => void): () => void {
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
}

function readLocalStorageString(key: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(key) || '').trim();
  } catch {
    return '';
  }
}

function writeLocalStorageString(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = value.trim();
  try {
    if (trimmed) {
      window.localStorage.setItem(key, trimmed);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
  if (isNativeApp()) {
    void (trimmed
      ? SecureStorage.setItem(key, trimmed).catch(() => undefined)
      : SecureStorage.removeItem(key).catch(() => undefined));
  }
}

export async function hydrateSupabasePersistentStorage(): Promise<void> {
  if (!isNativeApp() || typeof window === 'undefined') return;
  const keys = [
    SUPABASE_URL_STORAGE_KEY,
    SUPABASE_ANON_KEY_STORAGE_KEY,
    SUPABASE_ROOM_ID_STORAGE_KEY,
    SUPABASE_EMAIL_STORAGE_KEY,
  ];
  let changed = false;
  for (const key of keys) {
    try {
      const existing = readLocalStorageString(key);
      if (!existing) {
        const secureVal = await SecureStorage.getItem(key);
        if (typeof secureVal === 'string' && secureVal.trim()) {
          window.localStorage.setItem(key, secureVal.trim());
          changed = true;
        }
      }
    } catch {
      // Ignore native SecureStorage errors
    }
  }
  if (changed) {
    cachedClient = null;
    cachedClientUrl = '';
    cachedClientKey = '';
    notifySupabaseConfigChanged();
  }
}

export function getStoredSupabaseEmail(): string {
  return readLocalStorageString(SUPABASE_EMAIL_STORAGE_KEY);
}

export function setStoredSupabaseEmail(email: string): void {
  writeLocalStorageString(SUPABASE_EMAIL_STORAGE_KEY, email.trim());
}

export function sanitizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Remove accidental consecutive scheme prefixes like "https://https://..."
  let normalized = trimmed.replace(/^(https?:\/\/)+(?=https?:\/\/)/i, '');

  // If the URL was accidentally pasted twice back-to-back (e.g. "https://a.supabase.cohttps://a.supabase.co"
  // or separated by whitespace/slash), pick the last complete http(s) segment that parses cleanly.
  const segments = normalized
    .split(/(?=https?:\/\/)/i)
    .map((part) => part.trim())
    .filter(Boolean);

  let candidate = normalized;
  if (segments.length > 1) {
    for (let i = segments.length - 1; i >= 0; i--) {
      try {
        const testParsed = new URL(segments[i]);
        if ((testParsed.protocol === 'https:' || testParsed.protocol === 'http:') && testParsed.hostname) {
          candidate = segments[i];
          break;
        }
      } catch {
        // Ignore unparseable fragment
      }
    }
  } else if (!/^https?:\/\//i.test(candidate) && /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return candidate.replace(/\/rest\/v1\/?.*$/i, '').replace(/\/+$/, '');
    }
    const cleanPath = parsed.pathname
      .replace(/\/+(rest|auth|realtime|storage|functions)\/v\d+.*$/i, '')
      .replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return candidate.replace(/\/rest\/v1\/?.*$/i, '').replace(/\/+$/, '');
  }
}

export function isValidSupabaseUrl(raw: string): boolean {
  const cleaned = sanitizeSupabaseUrl(raw);
  if (!cleaned) return false;
  try {
    const parsed = new URL(cleaned);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function getSupabaseConfigInfo(): {
  url: string;
  anonKey: string;
  storedUrl: string;
  storedAnonKey: string;
  envUrl: string;
  envAnonKey: string;
  source: 'localStorage' | 'env' | 'server' | 'none';
} {
  const storedUrl = sanitizeSupabaseUrl(readLocalStorageString(SUPABASE_URL_STORAGE_KEY));
  const storedAnonKey = readLocalStorageString(SUPABASE_ANON_KEY_STORAGE_KEY);
  const viteUrl = sanitizeSupabaseUrl((import.meta.env.VITE_SUPABASE_URL || '').trim());
  const viteKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serverUrl = sanitizeSupabaseUrl(serverConfigCache.supabaseUrl);
  const envUrl = viteUrl || serverUrl;
  const envAnonKey = viteKey || serverConfigCache.supabaseAnonKey;

  if (storedUrl && storedAnonKey) {
    return {
      url: storedUrl,
      anonKey: storedAnonKey,
      storedUrl,
      storedAnonKey,
      envUrl,
      envAnonKey,
      source: 'localStorage',
    };
  }
  if (viteUrl && viteKey) {
    return {
      url: viteUrl,
      anonKey: viteKey,
      storedUrl,
      storedAnonKey,
      envUrl,
      envAnonKey,
      source: 'env',
    };
  }
  if (serverConfigCache.supabaseUrl && serverConfigCache.supabaseAnonKey) {
    return {
      url: serverConfigCache.supabaseUrl,
      anonKey: serverConfigCache.supabaseAnonKey,
      storedUrl,
      storedAnonKey,
      envUrl,
      envAnonKey,
      source: 'server',
    };
  }
  const mergedUrl = storedUrl || envUrl;
  const mergedKey = storedAnonKey || envAnonKey;
  return {
    url: mergedUrl,
    anonKey: mergedKey,
    storedUrl,
    storedAnonKey,
    envUrl,
    envAnonKey,
    source: mergedUrl && mergedKey ? 'localStorage' : 'none',
  };
}

export function isSupabaseConfigured(): boolean {
  const cfg = getSupabaseConfigInfo();
  return isValidSupabaseUrl(cfg.url) && cfg.anonKey.length > 10;
}

export async function loadSupabaseServerConfig(force = false): Promise<void> {
  if (typeof window === 'undefined') return;
  if (serverConfigLoaded && !force) return;
  if (serverConfigPromise && !force) return serverConfigPromise;

  serverConfigPromise = (async () => {
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        supabaseUrl?: unknown;
        supabaseAnonKey?: unknown;
      };
      const nextUrl =
        typeof data.supabaseUrl === 'string' ? sanitizeSupabaseUrl(data.supabaseUrl) : '';
      const nextKey = typeof data.supabaseAnonKey === 'string' ? data.supabaseAnonKey.trim() : '';
      const changed =
        nextUrl !== serverConfigCache.supabaseUrl ||
        nextKey !== serverConfigCache.supabaseAnonKey;
      serverConfigCache = {
        supabaseUrl: nextUrl,
        supabaseAnonKey: nextKey,
      };
      serverConfigLoaded = true;
      if (changed) {
        cachedClient = null;
        cachedClientUrl = '';
        cachedClientKey = '';
        notifySupabaseConfigChanged();
      }
    } catch {
      // Server config optional (e.g., native Android or static build)
    } finally {
      serverConfigPromise = null;
    }
  })();

  return serverConfigPromise;
}

export function saveSupabaseCredentials(url: string, anonKey: string): string {
  const cleanUrl = sanitizeSupabaseUrl(url);
  const cleanKey = anonKey.trim();
  writeLocalStorageString(SUPABASE_URL_STORAGE_KEY, cleanUrl);
  writeLocalStorageString(SUPABASE_ANON_KEY_STORAGE_KEY, cleanKey);
  cachedClient = null;
  cachedClientUrl = '';
  cachedClientKey = '';
  notifySupabaseConfigChanged();
  return cleanUrl;
}

export function clearSupabaseCredentials(): void {
  writeLocalStorageString(SUPABASE_URL_STORAGE_KEY, '');
  writeLocalStorageString(SUPABASE_ANON_KEY_STORAGE_KEY, '');
  cachedClient = null;
  cachedClientUrl = '';
  cachedClientKey = '';
  notifySupabaseConfigChanged();
}

export function getSupabaseRoomId(): string {
  return readLocalStorageString(SUPABASE_ROOM_ID_STORAGE_KEY);
}

export function setSupabaseRoomId(roomId: string): void {
  writeLocalStorageString(SUPABASE_ROOM_ID_STORAGE_KEY, roomId.trim());
  notifySupabaseConfigChanged();
}

export function formatSupabaseRoomOwnerId(roomId: string): string | null {
  const clean = roomId.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  if (clean.length < 4) return null;
  return `room:${clean}`;
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfigInfo();
  if (!isValidSupabaseUrl(cfg.url) || cfg.anonKey.length <= 10) {
    cachedClient = null;
    cachedClientUrl = '';
    cachedClientKey = '';
    return null;
  }
  if (cachedClient && cachedClientUrl === cfg.url && cachedClientKey === cfg.anonKey) {
    return cachedClient;
  }
  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });
  cachedClientUrl = cfg.url;
  cachedClientKey = cfg.anonKey;
  return cachedClient;
}

export function mapSupabaseUserToCloudUser(user: SupabaseAuthUser | null): CloudUser | null {
  if (!user) return null;
  const emailVerified = Boolean(user.email_confirmed_at || user.confirmed_at);
  return {
    uid: user.id,
    email: user.email ?? null,
    displayName:
      (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
      user.email ||
      'Supabase-Konto',
    emailVerified,
    provider: 'supabase',
    hasPasswordProvider: true,
  };
}

export function buildSupabaseRoomCloudUser(roomId: string): CloudUser | null {
  const ownerId = formatSupabaseRoomOwnerId(roomId);
  if (!ownerId) return null;
  let displayLabel = `Raum: ${roomId.trim()}`;
  try {
    const cfgUrl = (getSupabaseConfigInfo().url || '').trim().toLowerCase();
    const isHeimV4 =
      cfgUrl.length > 0 && !cfgUrl.includes('.supabase.co') && !cfgUrl.includes('.supabase.in');
    if (isHeimV4) {
      let syncUser = '';
      if (typeof window !== 'undefined') {
        const rawNet = window.localStorage.getItem('mx.net.connections.v1');
        if (rawNet) {
          const parsed = JSON.parse(rawNet) as { heimBenutzerName?: string };
          syncUser = String(parsed.heimBenutzerName || '').trim().toLowerCase();
        }
      }
      displayLabel = `👤 Konto: ${syncUser || 'walter'}`;
    }
  } catch {
    // Fallback auf Raum-Label
  }
  return {
    uid: ownerId,
    email: null,
    displayName: displayLabel,
    emailVerified: true,
    provider: 'supabase-room',
    hasPasswordProvider: false,
  };
}

function mapSupabaseAuthError(err: unknown): string {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : String(err ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-Mail-Adresse oder Passwort ist falsch.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Deine E-Mail-Adresse wurde in Supabase noch nicht bestätigt. Bitte prüfe dein Postfach.';
  }
  if (lower.includes('user already registered')) {
    return 'Für diese E-Mail-Adresse existiert in Supabase bereits ein Konto. Wechsle auf „Anmelden“.';
  }
  if (lower.includes('password should be at least')) {
    return 'Das Passwort muss mindestens 6 Zeichen lang sein.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Netzwerkfehler bei der Verbindung zu Supabase. Bitte URL, Key und Internetverbindung prüfen.';
  }
  return msg || 'Supabase-Anmeldung fehlgeschlagen.';
}

export async function signInWithSupabaseEmailPassword(
  email: string,
  password: string
): Promise<CloudUser> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase URL und Anon Key sind noch nicht konfiguriert.');
  }
  const cleanEmail = email.trim();
  if (!cleanEmail) throw new Error('Bitte gib deine E-Mail-Adresse ein.');
  if (!password) throw new Error('Bitte gib dein Passwort ein.');

  const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });
  if (error || !data.user) {
    throw new Error(mapSupabaseAuthError(error));
  }
  setStoredSupabaseEmail(data.user.email ?? cleanEmail);
  return mapSupabaseUserToCloudUser(data.user)!;
}

export async function registerWithSupabaseEmailPassword(
  email: string,
  password: string
): Promise<{ user: CloudUser; verificationSent: boolean }> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase URL und Anon Key sind noch nicht konfiguriert.');
  }
  const cleanEmail = email.trim();
  if (!cleanEmail) throw new Error('Bitte gib deine E-Mail-Adresse ein.');
  if (password.length < 6) {
    throw new Error('Bitte wähle ein Passwort mit mindestens 6 Zeichen.');
  }

  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password,
  });
  if (error || !data.user) {
    throw new Error(mapSupabaseAuthError(error));
  }
  setStoredSupabaseEmail(data.user.email ?? cleanEmail);
  const mapped = mapSupabaseUserToCloudUser(data.user)!;
  return {
    user: mapped,
    verificationSent: !mapped.emailVerified,
  };
}

export async function signOutFromSupabase(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

export async function getCurrentSupabaseUser(): Promise<CloudUser | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return mapSupabaseUserToCloudUser(data.session?.user ?? null);
}

export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
  tablesReady?: boolean;
}> {
  const cfg = getSupabaseConfigInfo();
  if (cfg.url && defaultChatSyncProviderRouter.isLocalBlockSyncEndpoint(cfg.url)) {
    return defaultChatSyncProviderRouter.getBlockSyncProvider().testConnection();
  }
  if (!isValidSupabaseUrl(cfg.url)) {
    return {
      ok: false,
      message: 'Bitte eine gültige Supabase URL eingeben (z. B. https://xyz.supabase.co).',
    };
  }
  if (!cfg.anonKey || cfg.anonKey.length <= 10) {
    return {
      ok: false,
      message: 'Bitte einen gültigen Supabase Anon Key eintragen.',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, message: 'Supabase-Client konnte nicht initialisiert werden.' };
  }

  try {
    const convRes = await client.from('conversations').select('id').limit(1);
    if (convRes.error) {
      const msg = convRes.error.message || '';
      const code = convRes.error.code || '';
      if (
        code === '42P01' ||
        code === 'PGRST205' ||
        msg.toLowerCase().includes('relation') ||
        msg.toLowerCase().includes('does not exist') ||
        msg.toLowerCase().includes('schema cache')
      ) {
        return {
          ok: true,
          tablesReady: false,
          message:
            'Verbindung zu Supabase steht, aber die Tabellen „conversations“ / „messages“ fehlen noch. Kopiere unten das SQL-Setup und führe es im Supabase SQL-Editor aus.',
        };
      }
      if (code === '42501' || convRes.status === 401 || convRes.status === 403) {
        return {
          ok: false,
          tablesReady: false,
          message: `Zugriff verweigert (${code || convRes.status}): Prüfe Anon Key oder RLS-Policies im SQL-Setup.`,
        };
      }
      return {
        ok: false,
        message: `Supabase-Antwort: ${msg}`,
      };
    }

    const msgRes = await client.from('messages').select('id').limit(1);
    if (msgRes.error) {
      const msg = msgRes.error.message || '';
      const code = msgRes.error.code || '';
      if (
        code === '42P01' ||
        code === 'PGRST205' ||
        msg.toLowerCase().includes('relation') ||
        msg.toLowerCase().includes('does not exist')
      ) {
        return {
          ok: true,
          tablesReady: false,
          message:
            '„conversations“ existiert, aber die Tabelle „messages“ fehlt noch. Bitte komplettes SQL-Setup ausführen.',
        };
      }
    }

    return {
      ok: true,
      tablesReady: true,
      message: 'Verbindung erfolgreich! Tabellen „conversations“ & „messages“ sind einsatzbereit.',
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Verbindung fehlgeschlagen: ${err.message}`
          : 'Verbindung zu Supabase fehlgeschlagen.',
    };
  }
}
