import { defaultTabletHomeVaultAdapter, isNativeAndroidApp } from '../../modules/fileManager/tabletHomeVaultAdapter';
export type FolderAiAccessLevel = 'locked' | 'read-only' | 'read-write';

export type WorkspaceDefaultAiPolicy = 'garden-open' | 'zero-trust';

export type CoreRoomId = 'dokumente' | 'atelier' | 'privat' | 'papierkorb';

export interface ExtraWorkspaceMount {
  readonly id: string;
  readonly path: string;
  readonly label: string;
  readonly aiAccess: FolderAiAccessLevel;
}

export interface LiveRoomSnapshot {
  readonly id: CoreRoomId;
  readonly folderName: string;
  readonly fullPath: string;
  readonly exists: boolean;
  readonly fileCount: number;
  readonly aiAccess: FolderAiAccessLevel;
  readonly files: ReadonlyArray<{ name: string; isDir: boolean; sizeBytes: number }>;
}

export interface LiveWorkspaceServerStatus {
  readonly ok: boolean;
  readonly connected: boolean;
  readonly homePathInput: string;
  readonly resolvedHomePath: string;
  readonly rooms: readonly LiveRoomSnapshot[];
}

export interface WorkspaceFolderConfig {
  readonly homePath: string;
  readonly resolvedHomePath?: string;
  readonly defaultPolicy: WorkspaceDefaultAiPolicy;
  readonly autoPrivateSubfolder: boolean;
  readonly terminalStartsInHome: boolean;
  readonly roomLocks: Readonly<Record<CoreRoomId, FolderAiAccessLevel>>;
  readonly extraMounts: readonly ExtraWorkspaceMount[];
}

const STORAGE_KEY = 'matrixel.workspace.folder.v1';

const DEFAULT_ROOM_LOCKS: Record<CoreRoomId, FolderAiAccessLevel> = {
  dokumente: 'read-write',
  atelier: 'read-write',
  privat: 'locked',
  papierkorb: 'read-only',
};

const DEFAULT_CONFIG: WorkspaceFolderConfig = {
  homePath: '~/Matrixel-Heimat',
  defaultPolicy: 'garden-open',
  autoPrivateSubfolder: true,
  terminalStartsInHome: true,
  roomLocks: DEFAULT_ROOM_LOCKS,
  extraMounts: [],
};

const HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'Matrixel',
};

export class WorkspaceFolderDomain {
  private readonly storageKey: string;

  public constructor(storageKey: string = STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  public load(): WorkspaceFolderConfig {
    if (typeof window === 'undefined') return DEFAULT_CONFIG;
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return DEFAULT_CONFIG;
      const parsed = JSON.parse(raw) as Partial<WorkspaceFolderConfig>;
      return {
        homePath:
          typeof parsed.homePath === 'string' && parsed.homePath.trim()
            && parsed.homePath.trim() !== '~/Matrixel' ? parsed.homePath.trim()
            : DEFAULT_CONFIG.homePath,
        resolvedHomePath:
          typeof parsed.resolvedHomePath === 'string' ? parsed.resolvedHomePath : undefined,
        defaultPolicy:
          parsed.defaultPolicy === 'zero-trust' ? 'zero-trust' : 'garden-open',
        autoPrivateSubfolder: parsed.autoPrivateSubfolder !== false,
        terminalStartsInHome: parsed.terminalStartsInHome !== false,
        roomLocks: {
          dokumente: parsed.roomLocks?.dokumente || 'read-write',
          atelier: parsed.roomLocks?.atelier || 'read-write',
          privat: 'locked',
          papierkorb: parsed.roomLocks?.papierkorb || 'read-only',
        },
        extraMounts: Array.isArray(parsed.extraMounts)
          ? parsed.extraMounts.filter(
              (m): m is ExtraWorkspaceMount =>
                Boolean(m && typeof m.id === 'string' && typeof m.path === 'string')
            )
          : [],
      };
    } catch {
      return DEFAULT_CONFIG;
    }
  }

  public save(next: WorkspaceFolderConfig): WorkspaceFolderConfig {
    const normalized: WorkspaceFolderConfig = {
      ...next,
      homePath: next.homePath.trim() || DEFAULT_CONFIG.homePath,
      roomLocks: { ...next.roomLocks, privat: 'locked' },
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(this.storageKey, JSON.stringify(normalized));
        window.dispatchEvent(
          new CustomEvent('matrixel:workspace-config-changed', { detail: normalized })
        );
      } catch {
        // Ignore quota errors
      }
    }
    return normalized;
  }

  public async fetchServerStatus(): Promise<LiveWorkspaceServerStatus | null> {
    if (isNativeAndroidApp()) return defaultTabletHomeVaultAdapter.buildWorkspaceStatus();
    try {
      const res = await fetch('/api/workspace/status', { headers: HEADERS });
      if (!res.ok) return null;
      const data = (await res.json()) as LiveWorkspaceServerStatus;
      if (data?.ok) {
        const cur = this.load();
        this.save({ ...cur, resolvedHomePath: data.resolvedHomePath });
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }

  public async applyToServer(partial?: Partial<WorkspaceFolderConfig>): Promise<{
    config: WorkspaceFolderConfig;
    serverStatus: LiveWorkspaceServerStatus | null;
  }> {
    const merged = this.save({ ...this.load(), ...(partial || {}) });
    if (isNativeAndroidApp()) return { config: merged, serverStatus: await defaultTabletHomeVaultAdapter.buildWorkspaceStatus() };
    try {
      const res = await fetch('/api/workspace/apply', {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({
          homePath: merged.homePath,
          defaultPolicy: merged.defaultPolicy,
          terminalStartsInHome: merged.terminalStartsInHome,
          roomLocks: merged.roomLocks,
        }),
      });
      if (!res.ok) return { config: merged, serverStatus: null };
      const data = (await res.json()) as LiveWorkspaceServerStatus;
      if (data?.ok) {
        const updated = this.save({
          ...merged,
          homePath: data.homePathInput || merged.homePath,
          resolvedHomePath: data.resolvedHomePath,
        });
        return { config: updated, serverStatus: data };
      }
      return { config: merged, serverStatus: null };
    } catch {
      return { config: merged, serverStatus: null };
    }
  }

  public async createSampleNoteInRoom(roomId: CoreRoomId): Promise<LiveWorkspaceServerStatus | null> {
    if (isNativeAndroidApp()) {
      const folder = roomId === 'atelier' ? 'Atelier' : roomId === 'privat' ? 'Privat' : roomId === 'papierkorb' ? 'Papierkorb' : 'Dokumente';
      await defaultTabletHomeVaultAdapter.writeTextFile(`${folder}/Willkommen-${folder}.md`, `# ${folder}\n\nErstellt im Matrixel-Heimat-Tresor auf deinem Tablet.`);
      return defaultTabletHomeVaultAdapter.buildWorkspaceStatus();
    }
    try {
      const res = await fetch('/api/workspace/create-sample-note', {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({ roomId }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as LiveWorkspaceServerStatus;
      return data?.ok ? data : null;
    } catch {
      return null;
    }
  }

  public cycleRoomLock(roomId: CoreRoomId): WorkspaceFolderConfig {
    if (roomId === 'privat') return this.load();
    const order: FolderAiAccessLevel[] = ['read-write', 'read-only', 'locked'];
    const cur = this.load();
    const nextLevel = order[(order.indexOf(cur.roomLocks[roomId]) + 1) % order.length];
    return this.save({
      ...cur,
      roomLocks: { ...cur.roomLocks, [roomId]: nextLevel, privat: 'locked' },
    });
  }

  public updateDefaultPolicy(policy: WorkspaceDefaultAiPolicy): WorkspaceFolderConfig {
    const cur = this.load();
    const nextLocks: Record<CoreRoomId, FolderAiAccessLevel> =
      policy === 'zero-trust'
        ? { dokumente: 'locked', atelier: 'locked', privat: 'locked', papierkorb: 'locked' }
        : { dokumente: 'read-write', atelier: 'read-write', privat: 'locked', papierkorb: 'read-only' };
    return this.save({ ...cur, defaultPolicy: policy, roomLocks: nextLocks });
  }

  public toggleTerminalInHome(): WorkspaceFolderConfig {
    const cur = this.load();
    return this.save({ ...cur, terminalStartsInHome: !cur.terminalStartsInHome });
  }

  public addExtraMount(
    rawPath: string,
    aiAccess: FolderAiAccessLevel = 'locked'
  ): WorkspaceFolderConfig {
    const cleanPath = rawPath.trim();
    if (!cleanPath) return this.load();
    const cur = this.load();
    if (cur.extraMounts.some((m) => m.path === cleanPath)) return cur;
    const parts = cleanPath.replace(/\/+$/, '').split('/');
    const label = parts[parts.length - 1] || cleanPath;
    return this.save({
      ...cur,
      extraMounts: [
        ...cur.extraMounts,
        {
          id: `mnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          path: cleanPath,
          label,
          aiAccess,
        },
      ],
    });
  }

  public cycleMountAccess(mountId: string): WorkspaceFolderConfig {
    const order: FolderAiAccessLevel[] = ['locked', 'read-only', 'read-write'];
    const cur = this.load();
    return this.save({
      ...cur,
      extraMounts: cur.extraMounts.map((m) =>
        m.id === mountId
          ? { ...m, aiAccess: order[(order.indexOf(m.aiAccess) + 1) % order.length] }
          : m
      ),
    });
  }

  public removeExtraMount(mountId: string): WorkspaceFolderConfig {
    const cur = this.load();
    return this.save({
      ...cur,
      extraMounts: cur.extraMounts.filter((m) => m.id !== mountId),
    });
  }
}

export const defaultWorkspaceFolderDomain = new WorkspaceFolderDomain();
