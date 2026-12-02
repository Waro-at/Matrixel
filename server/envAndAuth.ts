import dotenv from 'dotenv';
import type { Request } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { getApp, getApps, initializeApp, type App as FirebaseAdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const rawServerDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();
export const SERVER_DIR =
  path.basename(rawServerDir) === 'server' ? path.resolve(rawServerDir, '..') : rawServerDir;

const DYNAMIC_ENV_KEYS = new Set([
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'OPENROUTER_API_KEY',
  'MISTRAL_API_KEY',
  'ALLOWED_CLOUD_USER_EMAILS',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
]);
let lastLocalEnvMtimeMs = -1;
export const loadedFromLocalEnvKeys = new Set<string>();

export function syncLocalEnvFromFile(): void {
  const envPath = path.join(SERVER_DIR, '.env');
  try {
    if (!fs.existsSync(envPath)) return;
    const stat = fs.statSync(envPath);
    if (stat.mtimeMs === lastLocalEnvMtimeMs) return;
    lastLocalEnvMtimeMs = stat.mtimeMs;

    const raw = fs.readFileSync(envPath, 'utf8');
    const parsed = dotenv.parse(raw);

    for (const key of DYNAMIC_ENV_KEYS) {
      if (Object.prototype.hasOwnProperty.call(parsed, key)) {
        const val = parsed[key];
        if (val !== undefined) {
          process.env[key] = val;
          loadedFromLocalEnvKeys.add(key);
        }
      } else if (loadedFromLocalEnvKeys.has(key)) {
        delete process.env[key];
        loadedFromLocalEnvKeys.delete(key);
      }
    }
  } catch {
    // Ignore unreadable .env file
  }
}

export const PORT = Number(process.env.PORT) || 3000;

export function hasConfiguredEnvKey(rawValue: string | undefined, placeholder?: string): boolean {
  const v = rawValue?.trim();
  if (!v) return false;
  if (placeholder && v === placeholder) return false;
  if (/^(MY_|YOUR_|DEIN_|sk-placeholder|xxx)/i.test(v)) return false;
  return true;
}

export function parseAllowedCloudEmails(): Set<string> {
  const raw = process.env.ALLOWED_CLOUD_USER_EMAILS || '';
  const emails = new Set<string>();
  for (const part of raw.split(/[,;\n\r]+/)) {
    const clean = part.trim().toLowerCase();
    if (clean && clean.includes('@')) {
      emails.add(clean);
    }
  }
  return emails;
}

export function resolveFirebaseProjectIdForServer(): string | null {
  const envId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (envId && !envId.includes('remixed-project-id')) {
    return envId;
  }

  try {
    const configPath = path.join(SERVER_DIR, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as { projectId?: unknown };
      if (
        typeof parsed.projectId === 'string' &&
        parsed.projectId.trim() &&
        !parsed.projectId.includes('remixed-project-id') &&
        !parsed.projectId.trim().startsWith('your-')
      ) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Ignore unreadable config file
  }

  return null;
}

export function getFirebaseAdminAuth(projectId: string) {
  const adminApp: FirebaseAdminApp = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(adminApp);
}

export const EXPORTABLE_PROVIDER_ENV_MAP: ReadonlyArray<{
  provider: 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'mistral';
  envVar: string;
  placeholder?: string;
}> = [
  { provider: 'gemini', envVar: 'GEMINI_API_KEY', placeholder: 'MY_GEMINI_API_KEY' },
  { provider: 'openai', envVar: 'OPENAI_API_KEY' },
  { provider: 'anthropic', envVar: 'ANTHROPIC_API_KEY' },
  { provider: 'openrouter', envVar: 'OPENROUTER_API_KEY' },
  { provider: 'mistral', envVar: 'MISTRAL_API_KEY' },
];

export const isSameOriginOrLocalKeyRequest = (req: Request): boolean => {
  const requestedWith = (req.header('x-requested-with') || '').trim().toLowerCase();
  const hasBearerAuth = /^Bearer\s+\S+/i.test((req.header('authorization') || '').trim());
  if (requestedWith !== 'matrixel' && !hasBearerAuth) {
    return false;
  }
  const origin = (req.header('origin') || '').trim();
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      const expectedHost = (
        req.header('x-forwarded-host') ||
        req.header('host') ||
        ''
      )
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (expectedHost && parsedOrigin.host.toLowerCase() !== expectedHost) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
};

const formatSafeDotEnvValue = (rawValue: string): string => {
  if (/^[A-Za-z0-9_.:@/+=-]+$/.test(rawValue)) {
    return rawValue;
  }
  const escaped = rawValue.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
};

export const upsertLocalEnvFileKeys = (updates: Record<string, string>): void => {
  const entries = Object.entries(updates);
  if (entries.length === 0) return;

  const envPath = path.join(SERVER_DIR, '.env');
  const existingRaw = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const lines = existingRaw.length > 0 ? existingRaw.split(/\r?\n/) : [];
  const remaining = new Map<string, string>(entries);

  const nextLines = lines.map((line) => {
    const match = /^\s*([A-Z0-9_]+)\s*=/.exec(line);
    if (!match) return line;
    const keyName = match[1];
    if (!remaining.has(keyName)) return line;
    const val = remaining.get(keyName)!;
    remaining.delete(keyName);
    return `${keyName}=${formatSafeDotEnvValue(val)}`;
  });

  for (const [keyName, val] of remaining.entries()) {
    nextLines.push(`${keyName}=${formatSafeDotEnvValue(val)}`);
  }

  const finalContent = `${nextLines.join('\n').replace(/\n+$/, '')}\n`;
  fs.writeFileSync(envPath, finalContent, { encoding: 'utf8', mode: 0o600 });
  lastLocalEnvMtimeMs = -1;
  syncLocalEnvFromFile();
};

let cachedLocalVaultDir: string | null = null;
export const resolveLocalVaultDir = (): string => {
  if (cachedLocalVaultDir && fs.existsSync(cachedLocalVaultDir)) {
    return cachedLocalVaultDir;
  }
  const homeDir = os.homedir();
  const candidates = [
    path.join(homeDir, 'Matrixel-Tresor', 'local-vault'),
    path.join(homeDir, '.config', 'Matrixel', 'local-vault'),
    path.join(SERVER_DIR, '.matrixel-local-vault'),
  ];
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.accessSync(dir, fs.constants.W_OK | fs.constants.R_OK);
      cachedLocalVaultDir = dir;
      return dir;
    } catch {
      // Try next candidate
    }
  }
  throw new Error('Kein beschreibbarer Ordner für den lokalen Festplatten-Tresor gefunden.');
};
