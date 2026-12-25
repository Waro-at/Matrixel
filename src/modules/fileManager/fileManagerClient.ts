import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import type { FolderAiAccessLevel } from '../../core/settings/WorkspaceFolderDomain';
import { translateGlobal } from '../../i18n/LanguageContext';
import { defaultTabletHomeVaultAdapter, isNativeAndroidApp } from './tabletHomeVaultAdapter';

export interface MatrixelFileItem {
  readonly name: string;
  readonly relPath: string;
  readonly isDir: boolean;
  readonly sizeBytes: number;
  readonly mtimeMs: number;
  readonly ext: string;
  readonly aiAccess: FolderAiAccessLevel;
  readonly fixedLock: boolean;
  readonly inheritedLock: boolean;
  readonly trashOrigin?: string;
  readonly writable?: boolean;
  readonly executable?: boolean;
}

export interface DirectoryListingResponse {
  readonly ok: boolean;
  readonly error?: string;
  readonly activeUserId?: string;
  readonly homePathInput: string;
  readonly resolvedHomePath: string;
  readonly defaultPolicy: 'garden-open' | 'zero-trust';
  readonly currentRelDir: string;
  readonly trashCount: number;
  readonly entries: readonly MatrixelFileItem[];
  readonly lockNotice?: string | null;
  readonly trashedItem?: { trashRelPath: string; originalRelPath: string };
  readonly restoredRelPath?: string;
}

export interface HumanFilePreviewPayload {
  readonly ok: boolean;
  readonly error?: string;
  readonly kind: 'image' | 'text' | 'binary';
  readonly name: string;
  readonly relPath: string;
  readonly sizeBytes: number;
  readonly aiAccess: FolderAiAccessLevel;
  readonly dataUrl?: string;
  readonly textContent?: string;
}

export function formatHumanBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export class MatrixelFileManagerClient {
  private gibHeaders(mitJson = true): Record<string, string> {
    return {
      ...defaultOsBenutzerDomain.gibAuthHeaders(mitJson),
      'X-Requested-With': 'Matrixel',
    };
  }

  private notifyChanged(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
    }
  }

  public async list(dir: string = ''): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) return defaultTabletHomeVaultAdapter.list(dir);
    const res = await fetch(`/api/files/list?dir=${encodeURIComponent(dir)}`, {
      headers: this.gibHeaders(false),
      cache: 'no-store',
    });
    return (await res.json()) as DirectoryListingResponse;
  }

  public async toggleLock(relPath: string, currentDir: string): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) {
      const r = await defaultTabletHomeVaultAdapter.toggleLock(relPath, currentDir);
      this.notifyChanged();
      return r;
    }
    const res = await fetch('/api/files/toggle-lock', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ relPath, currentDir }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async createFolder(parentDir: string, name: string): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) {
      const r = await defaultTabletHomeVaultAdapter.createFolder(parentDir, name);
      this.notifyChanged();
      return r;
    }
    const res = await fetch('/api/files/mkdir', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ parentDir, name }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async writeTextFile(relPath: string, content: string): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) {
      const r = await defaultTabletHomeVaultAdapter.writeTextFile(relPath, content);
      this.notifyChanged();
      return r;
    }
    const res = await fetch('/api/files/write-text', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ relPath, content }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async uploadBrowserFile(parentDir: string, file: File): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) {
      const r = await defaultTabletHomeVaultAdapter.uploadBrowserFile(parentDir, file);
      this.notifyChanged();
      return r;
    }
    const buf = await file.arrayBuffer();
    let binary = '';
    const bytes = new Uint8Array(buf);
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    const dataBase64 = window.btoa(binary);
    const res = await fetch('/api/files/upload', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ parentDir, fileName: file.name, dataBase64 }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }


  public async setPermissions(
    relPath: string,
    patch: { writable?: boolean; executable?: boolean; aiAccess?: FolderAiAccessLevel },
    currentDir: string
  ): Promise<DirectoryListingResponse> {
    const res = await fetch('/api/files/permissions', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ relPath, currentDir, ...patch }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async renameItem(
    relPath: string,
    newName: string,
    currentDir: string
  ): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) {
      const r = await defaultTabletHomeVaultAdapter.renameItem(relPath, newName, currentDir);
      this.notifyChanged();
      return r;
    }
    const res = await fetch('/api/files/rename', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ relPath, newName, currentDir }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async moveToTrash(relPath: string, currentDir: string): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) {
      const r = await defaultTabletHomeVaultAdapter.moveToTrash(relPath, currentDir);
      this.notifyChanged();
      return r;
    }
    const res = await fetch('/api/files/trash', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ relPath, currentDir }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async restoreFromTrash(
    trashRelPath: string,
    currentDir: string
  ): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) {
      const r = await defaultTabletHomeVaultAdapter.restoreFromTrash(trashRelPath, currentDir);
      this.notifyChanged();
      return r;
    }
    const res = await fetch('/api/files/restore', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ trashRelPath, currentDir }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async emptyTrash(): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) {
      const r = await defaultTabletHomeVaultAdapter.emptyTrash();
      this.notifyChanged();
      return r;
    }
    const res = await fetch('/api/files/empty-trash', {
      method: 'POST',
      headers: this.gibHeaders(true),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async fetchHumanPreview(relPath: string): Promise<HumanFilePreviewPayload> {
    if (isNativeAndroidApp()) return defaultTabletHomeVaultAdapter.fetchHumanPreview(relPath);
    const res = await fetch(`/api/files/human-preview?relPath=${encodeURIComponent(relPath)}`, {
      headers: this.gibHeaders(false),
    });
    return (await res.json()) as HumanFilePreviewPayload;
  }

  public async sendFileToChat(relPath: string): Promise<{ ok: boolean; error?: string }> {
    if (isNativeAndroidApp()) return defaultTabletHomeVaultAdapter.sendFileToChat(relPath);
    const res = await fetch(`/api/files/ai-attach?relPath=${encodeURIComponent(relPath)}`, {
      headers: this.gibHeaders(false),
    });
    const payload = (await res.json()) as {
      ok?: boolean;
      error?: string;
      fileName?: string;
      mimeType?: string;
      dataBase64?: string;
    };
    if (!res.ok || !payload.ok || !payload.dataBase64 || !payload.fileName) {
      return { ok: false, error: payload.error || translateGlobal('os.fm.errAttach') };
    }
    const bin = window.atob(payload.dataBase64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const file = new File([arr], payload.fileName, {
      type: payload.mimeType || 'application/octet-stream',
    });
    window.dispatchEvent(new CustomEvent('matrixel:composer-attach-file', { detail: { file } }));
    return { ok: true };
  }


  public async readAsBrowserFile(
    relPath: string,
    forAi = false
  ): Promise<{ ok: boolean; file?: File; relPath?: string; error?: string }> {
    if (isNativeAndroidApp()) {
      const prev = await defaultTabletHomeVaultAdapter.fetchHumanPreview(relPath);
      if (!prev.ok) return { ok: false, error: prev.error || 'Datei konnte nicht gelesen werden.' };
      if (forAi && prev.aiAccess === 'locked') {
        return { ok: false, error: '🔒 KI-Schloss aktiv: Datei ist für KIs gesperrt.' };
      }
      if (prev.dataUrl) {
        const r = await fetch(prev.dataUrl);
        const b = await r.blob();
        return { ok: true, relPath, file: new File([b], prev.name, { type: b.type || 'image/png' }) };
      }
      const txtBlob = new Blob([prev.textContent || ''], { type: 'text/plain;charset=utf-8' });
      return { ok: true, relPath, file: new File([txtBlob], prev.name, { type: 'text/plain' }) };
    }
    const res = await fetch(
      `/api/files/user-open?relPath=${encodeURIComponent(relPath)}&forAi=${forAi ? '1' : '0'}`,
      { headers: this.gibHeaders(false) }
    );
    let payload: {
      ok?: boolean;
      error?: string;
      fileName?: string;
      relPath?: string;
      mimeType?: string;
      dataBase64?: string;
    } | null = null;
    try {
      payload = await res.json();
    } catch {
      return { ok: false, error: `Server-Antwort ungültig (HTTP ${res.status}).` };
    }
    if (!res.ok || !payload?.ok || typeof payload.dataBase64 !== 'string' || !payload.fileName) {
      return { ok: false, error: payload?.error || 'Datei konnte nicht geöffnet werden.' };
    }
    const ext = (payload.fileName.split('.').pop() || '').toLowerCase();
    const extMimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      bmp: 'image/bmp',
      svg: 'image/svg+xml',
    };
    const safeMime =
      payload.mimeType && payload.mimeType !== 'application/octet-stream'
        ? payload.mimeType
        : extMimeMap[ext] || 'application/octet-stream';
    const dataResp = await fetch(`data:${safeMime};base64,${payload.dataBase64}`);
    const blob = await dataResp.blob();
    const file = new File([blob], payload.fileName, { type: safeMime });
    return { ok: true, file, relPath: payload.relPath || relPath };
  }


  public async copyOrMove(
    srcRelPath: string,
    destDir: string,
    mode: 'copy' | 'move',
    currentDir?: string
  ): Promise<DirectoryListingResponse & { targetRelPath?: string }> {
    const res = await fetch('/api/files/copy-or-move', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({
        srcRelPath,
        destDir,
        mode,
        currentDir: currentDir ?? destDir,
      }),
    });
    const data = (await res.json()) as DirectoryListingResponse & { targetRelPath?: string };
    this.notifyChanged();
    return data;
  }

  public async listLinuxDownloads(): Promise<{
    ok: boolean;
    dir?: string;
    entries: Array<{ name: string; isDir: boolean; sizeBytes: number; mtimeMs: number; ext: string }>;
    error?: string;
  }> {
    if (isNativeAndroidApp()) return { ok: true, dir: 'Downloads', entries: [] };
    const res = await fetch('/api/files/linux-downloads', {
      headers: this.gibHeaders(false),
    });
    return (await res.json()) as {
      ok: boolean;
      dir?: string;
      entries: Array<{ name: string; isDir: boolean; sizeBytes: number; mtimeMs: number; ext: string }>;
      error?: string;
    };
  }

  public async importLinuxDownload(
    name: string,
    destDir: string
  ): Promise<DirectoryListingResponse & { importedRelPath?: string; fileName?: string }> {
    const res = await fetch('/api/files/import-linux-download', {
      method: 'POST',
      headers: this.gibHeaders(true),
      body: JSON.stringify({ name, destDir }),
    });
    const data = (await res.json()) as DirectoryListingResponse & {
      importedRelPath?: string;
      fileName?: string;
    };
    this.notifyChanged();
    return data;
  }

  public getStreamUrl(relPath: string): string {
    const uid = defaultOsBenutzerDomain.gibAktivenBenutzer().id;
    const tok = defaultOsZustandsClient.gibKontext().sessionToken;
    const params = new URLSearchParams({ relPath, mxUser: uid });
    if (tok) params.set('mxSession', tok);
    return `/api/files/stream?${params.toString()}`;
  }
}

export const defaultFileManagerClient = new MatrixelFileManagerClient();
