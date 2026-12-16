import { defaultTabletHomeVaultAdapter, isNativeAndroidApp } from './tabletHomeVaultAdapter';
import type { FolderAiAccessLevel } from '../../core/settings/WorkspaceFolderDomain';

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
}

export interface DirectoryListingResponse {
  readonly ok: boolean;
  readonly error?: string;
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

const HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'Matrixel',
};

export function formatHumanBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export class MatrixelFileManagerClient {
  private notifyChanged(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
    }
  }

  public async list(dir: string = ''): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) return defaultTabletHomeVaultAdapter.list(dir);
    const res = await fetch(`/api/files/list?dir=${encodeURIComponent(dir)}`, {
      headers: HEADERS,
    });
    return (await res.json()) as DirectoryListingResponse;
  }

  public async toggleLock(relPath: string, currentDir: string): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) { const r = await defaultTabletHomeVaultAdapter.toggleLock(relPath, currentDir); this.notifyChanged(); return r; }
    const res = await fetch('/api/files/toggle-lock', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ relPath, currentDir }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async createFolder(parentDir: string, name: string): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) { const r = await defaultTabletHomeVaultAdapter.createFolder(parentDir, name); this.notifyChanged(); return r; }
    const res = await fetch('/api/files/mkdir', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ parentDir, name }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async writeTextFile(relPath: string, content: string): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) { const r = await defaultTabletHomeVaultAdapter.writeTextFile(relPath, content); this.notifyChanged(); return r; }
    const res = await fetch('/api/files/write-text', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ relPath, content }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async uploadBrowserFile(parentDir: string, file: File): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) { const r = await defaultTabletHomeVaultAdapter.uploadBrowserFile(parentDir, file); this.notifyChanged(); return r; }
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
      headers: HEADERS,
      body: JSON.stringify({ parentDir, fileName: file.name, dataBase64 }),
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
      headers: HEADERS,
      body: JSON.stringify({ relPath, newName, currentDir }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async moveToTrash(relPath: string, currentDir: string): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) { const r = await defaultTabletHomeVaultAdapter.moveToTrash(relPath, currentDir); this.notifyChanged(); return r; }
    const res = await fetch('/api/files/trash', {
      method: 'POST',
      headers: HEADERS,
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
    if (isNativeAndroidApp()) { const r = await defaultTabletHomeVaultAdapter.restoreFromTrash(trashRelPath, currentDir); this.notifyChanged(); return r; }
    const res = await fetch('/api/files/restore', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ trashRelPath, currentDir }),
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async emptyTrash(): Promise<DirectoryListingResponse> {
    if (isNativeAndroidApp()) { const r = await defaultTabletHomeVaultAdapter.emptyTrash(); this.notifyChanged(); return r; }
    const res = await fetch('/api/files/empty-trash', {
      method: 'POST',
      headers: HEADERS,
    });
    const data = (await res.json()) as DirectoryListingResponse;
    this.notifyChanged();
    return data;
  }

  public async fetchHumanPreview(relPath: string): Promise<HumanFilePreviewPayload> {
    if (isNativeAndroidApp()) return defaultTabletHomeVaultAdapter.fetchHumanPreview(relPath);
    const res = await fetch(
      `/api/files/human-preview?relPath=${encodeURIComponent(relPath)}`,
      { headers: HEADERS }
    );
    return (await res.json()) as HumanFilePreviewPayload;
  }

  public async sendFileToChat(relPath: string): Promise<{ ok: boolean; error?: string }> {
    if (isNativeAndroidApp()) return defaultTabletHomeVaultAdapter.sendFileToChat(relPath);
    const res = await fetch(`/api/files/ai-attach?relPath=${encodeURIComponent(relPath)}`, {
      headers: HEADERS,
    });
    const payload = (await res.json()) as {
      ok?: boolean;
      error?: string;
      fileName?: string;
      mimeType?: string;
      dataBase64?: string;
    };
    if (!res.ok || !payload.ok || !payload.dataBase64 || !payload.fileName) {
      return { ok: false, error: payload.error || 'Datei konnte nicht angehängt werden.' };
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
}

export const defaultFileManagerClient = new MatrixelFileManagerClient();
