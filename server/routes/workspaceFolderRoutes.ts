import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest } from '../envAndAuth.ts';

export type RoomId = 'dokumente' | 'atelier' | 'privat' | 'papierkorb';
export type FolderAiAccess = 'locked' | 'read-only' | 'read-write';

export interface ServerWorkspaceState {
  homePathInput: string;
  resolvedHomePath: string;
  defaultPolicy: 'garden-open' | 'zero-trust';
  terminalStartsInHome: boolean;
  roomLocks: Record<RoomId, FolderAiAccess>;
  updatedAt: number;
}

const ROOM_DEFS: ReadonlyArray<{ id: RoomId; folderName: string }> = [
  { id: 'dokumente', folderName: 'Dokumente' },
  { id: 'atelier', folderName: 'Atelier' },
  { id: 'privat', folderName: 'Privat' },
  { id: 'papierkorb', folderName: 'Papierkorb' },
];

const CONFIG_DIR = path.join(os.homedir(), '.config', 'matrixel');
const CONFIG_FILE = path.join(CONFIG_DIR, 'workspace.json');

function resolveSafeUserPath(rawInput: string): { input: string; resolved: string } {
  const home = os.homedir();
  const trimmed = (rawInput || '~/Matrixel-Heimat').trim();
  let candidate: string;
  if (trimmed === '~') {
    candidate = path.join(home, 'Matrixel-Heimat');
  } else if (trimmed.startsWith('~/')) {
    candidate = path.resolve(home, trimmed.slice(2));
  } else if (path.isAbsolute(trimmed)) {
    candidate = path.resolve(trimmed);
  } else {
    candidate = path.resolve(home, trimmed);
  }

  // Sicherheits-Leitplanke: Niemals System-Wurzelverzeichnisse wie / oder /etc zulassen
  const forbiddenRoots = new Set(['/', '/etc', '/bin', '/usr', '/var', '/proc', '/sys', '/boot']);
  const isEngineRepo =
    candidate === process.cwd() ||
    (fs.existsSync(path.join(candidate, "package.json")) &&
      fs.existsSync(path.join(candidate, "server.ts")));
  if (forbiddenRoots.has(candidate) || candidate === home || isEngineRepo) {
    return { input: "~/Matrixel-Heimat", resolved: path.join(home, "Matrixel-Heimat") };
  }
  return { input: trimmed, resolved: candidate };
}

export function loadServerWorkspaceState(): ServerWorkspaceState {
  const fallback = resolveSafeUserPath('~/Matrixel-Heimat');
  const defaultState: ServerWorkspaceState = {
    homePathInput: fallback.input,
    resolvedHomePath: fallback.resolved,
    defaultPolicy: 'garden-open',
    terminalStartsInHome: true,
    roomLocks: {
      dokumente: 'read-write',
      atelier: 'read-write',
      privat: 'locked',
      papierkorb: 'read-only',
    },
    updatedAt: Date.now(),
  };

  try {
    if (!fs.existsSync(CONFIG_FILE)) return defaultState;
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) as Partial<ServerWorkspaceState>;
    const resolvedPair = resolveSafeUserPath(parsed.homePathInput || '~/Matrixel-Heimat');
    return {
      homePathInput: resolvedPair.input,
      resolvedHomePath: resolvedPair.resolved,
      defaultPolicy: parsed.defaultPolicy === 'zero-trust' ? 'zero-trust' : 'garden-open',
      terminalStartsInHome: parsed.terminalStartsInHome !== false,
      roomLocks: {
        dokumente: parsed.roomLocks?.dokumente || 'read-write',
        atelier: parsed.roomLocks?.atelier || 'read-write',
        privat: 'locked', // Eisernes Gesetz: Privat ist IMMER KI-gesperrt!
        papierkorb: parsed.roomLocks?.papierkorb || 'read-only',
      },
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return defaultState;
  }
}

function saveServerWorkspaceState(state: ServerWorkspaceState): void {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  const enforced: ServerWorkspaceState = {
    ...state,
    roomLocks: { ...state.roomLocks, privat: 'locked' },
    updatedAt: Date.now(),
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(enforced, null, 2), 'utf-8');
}

export function getConfiguredMatrixelHomeDir(): string {
  const st = loadServerWorkspaceState();
  if (st.terminalStartsInHome && fs.existsSync(st.resolvedHomePath)) {
    return st.resolvedHomePath;
  }
  return os.homedir();
}

function ensureHomeAndRoomsOnDisk(state: ServerWorkspaceState): void {
  fs.mkdirSync(state.resolvedHomePath, { recursive: true });
  for (const room of ROOM_DEFS) {
    const roomDir = path.join(state.resolvedHomePath, room.folderName);
    fs.mkdirSync(roomDir, { recursive: true });
    if (room.id === 'privat') {
      const lockMarker = path.join(roomDir, '.matrixel-ai-lock');
      if (!fs.existsSync(lockMarker)) {
        fs.writeFileSync(
          lockMarker,
          'MATRIXEL ZERO-TRUST LOCK: Dieser Ordner ist fuer jede KI gesperrt.\n',
          { encoding: 'utf-8', mode: 0o600 }
        );
      }
    }
  }
}

function inspectRooms(state: ServerWorkspaceState) {
  const homeExists = fs.existsSync(state.resolvedHomePath);
  const rooms = ROOM_DEFS.map((r) => {
    const fullPath = path.join(state.resolvedHomePath, r.folderName);
    let exists = false;
    let fileCount = 0;
    let files: Array<{ name: string; isDir: boolean; sizeBytes: number }> = [];
    try {
      if (fs.existsSync(fullPath)) {
        exists = true;
        const entries = fs
          .readdirSync(fullPath, { withFileTypes: true })
          .filter((e) => !e.name.startsWith('.'));
        fileCount = entries.length;
        files = entries.slice(0, 24).map((e) => {
          let sizeBytes = 0;
          try {
            if (e.isFile()) {
              sizeBytes = fs.statSync(path.join(fullPath, e.name)).size;
            }
          } catch {
            // ignore stat error
          }
          return { name: e.name, isDir: e.isDirectory(), sizeBytes };
        });
      }
    } catch {
      // ignore permission errors
    }
    return {
      id: r.id,
      folderName: r.folderName,
      fullPath,
      exists,
      fileCount,
      aiAccess: r.id === 'privat' ? ('locked' as FolderAiAccess) : state.roomLocks[r.id],
      files,
    };
  });

  return {
    ok: true,
    connected: homeExists,
    homePathInput: state.homePathInput,
    resolvedHomePath: state.resolvedHomePath,
    defaultPolicy: state.defaultPolicy,
    terminalStartsInHome: state.terminalStartsInHome,
    rooms,
  };
}

export function registerWorkspaceFolderRoutes(app: Express): void {
  app.get('/api/workspace/status', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Forbidden' });
      return;
    }
    const state = loadServerWorkspaceState();
    ensureHomeAndRoomsOnDisk(state);
    res.json(inspectRooms(state));
  });

  app.post('/api/workspace/apply', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Forbidden' });
      return;
    }
    try {
      const current = loadServerWorkspaceState();
      const body = (req.body || {}) as Record<string, unknown>;
      const pair = resolveSafeUserPath(
        typeof body.homePath === 'string' ? body.homePath : current.homePathInput
      );
      const incomingLocks = (body.roomLocks || {}) as Partial<Record<RoomId, FolderAiAccess>>;
      const nextPolicy =
        body.defaultPolicy === 'zero-trust'
          ? 'zero-trust'
          : body.defaultPolicy === 'garden-open'
            ? 'garden-open'
            : current.defaultPolicy;

      const nextState: ServerWorkspaceState = {
        homePathInput: pair.input,
        resolvedHomePath: pair.resolved,
        defaultPolicy: nextPolicy,
        terminalStartsInHome:
          typeof body.terminalStartsInHome === 'boolean'
            ? body.terminalStartsInHome
            : current.terminalStartsInHome,
        roomLocks: {
          dokumente: incomingLocks.dokumente || current.roomLocks.dokumente,
          atelier: incomingLocks.atelier || current.roomLocks.atelier,
          privat: 'locked',
          papierkorb: incomingLocks.papierkorb || current.roomLocks.papierkorb,
        },
        updatedAt: Date.now(),
      };

      ensureHomeAndRoomsOnDisk(nextState);
      saveServerWorkspaceState(nextState);
      res.json(inspectRooms(nextState));
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Ordner konnte nicht angelegt werden',
      });
    }
  });

  app.post('/api/workspace/create-sample-note', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Forbidden' });
      return;
    }
    try {
      const state = loadServerWorkspaceState();
      ensureHomeAndRoomsOnDisk(state);
      const roomId = (req.body?.roomId as RoomId) || 'dokumente';
      const roomDef = ROOM_DEFS.find((r) => r.id === roomId) || ROOM_DEFS[0];
      const targetDir = path.join(state.resolvedHomePath, roomDef.folderName);
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `Willkommen-in-${roomDef.folderName}-${stamp}.md`;
      const fullFile = path.join(targetDir, fileName);
      if (!fs.existsSync(fullFile)) {
        fs.writeFileSync(
          fullFile,
          `# ${roomDef.folderName}\n\nDieser Ordner liegt direkt in deinem Matrixel-Heimatordner:\n\`${targetDir}\`\n`,
          'utf-8'
        );
      }
      res.json(inspectRooms(state));
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Notiz konnte nicht erstellt werden',
      });
    }
  });
}
