import { Capacitor } from '@capacitor/core';
import { getFirebaseAuthHeaders } from '../firebase';

export interface CrossPlatformExportResult {
  ok: boolean;
  cancelled?: boolean;
  method: 'share' | 'server-bridge' | 'blob' | 'clipboard';
  savedOnDisk?: boolean;
}

function isAndroidOrNativeMobile(): boolean {
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '')) {
    return true;
  }
  return false;
}

function triggerClassicBlobDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function tryServerExportFallback(
  filename: string,
  content: string,
  mimeType: string
): Promise<{ ok: boolean; downloadPath?: string; savedOnDisk?: boolean }> {
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/local-vault/export-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      body: JSON.stringify({ filename, content, mimeType }),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      downloadPath?: string;
      savedOnDisk?: boolean;
    } | null;
    if (!data?.ok) return { ok: false };
    return {
      ok: true,
      downloadPath: typeof data.downloadPath === 'string' ? data.downloadPath : undefined,
      savedOnDisk: Boolean(data.savedOnDisk),
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Universal export helper for Linux/Windows Desktop, Web browsers, and native Android (Capacitor).
 * On Android/mobile, opens the native Share/Save sheet via navigator.share({ files }) first,
 * falling back cleanly to the server export endpoint (/api/local-vault/export-file) + Blob download.
 */
export async function exportFileCrossPlatform(
  filename: string,
  content: string,
  mimeType = 'application/json'
): Promise<CrossPlatformExportResult> {
  const isMobile = isAndroidOrNativeMobile();

  // 1. Native Android / Mobile Share Sheet (works reliably in Capacitor WebView & Android Chrome)
  if (isMobile && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([content], filename, { type: mimeType });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: filename,
        });
        return { ok: true, method: 'share' };
      }
    } catch (err) {
      // User dismissed the Android share dialog intentionally — do not treat as failure
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, cancelled: true, method: 'share' };
      }
      // Otherwise fall through to server export + blob fallback
    }
  }

  // 2. Mobile fallback via local server export-file + download bridge + classic Blob download
  if (isMobile) {
    const serverExport = await tryServerExportFallback(filename, content, mimeType);
    if (serverExport.ok && serverExport.downloadPath) {
      const a = document.createElement('a');
      a.href = serverExport.downloadPath;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return {
        ok: true,
        method: 'server-bridge',
        savedOnDisk: serverExport.savedOnDisk,
      };
    }

    // Classic Blob download attempt on mobile browsers
    try {
      triggerClassicBlobDownload(filename, content, mimeType);
      return { ok: true, method: 'blob', savedOnDisk: serverExport.savedOnDisk };
    } catch {
      // Final clipboard fallback for compact settings files on locked mobile WebViews
      if (
        content.length <= 2_000_000 &&
        typeof navigator !== 'undefined' &&
        navigator.clipboard?.writeText
      ) {
        await navigator.clipboard.writeText(content);
        return { ok: true, method: 'clipboard' };
      }
      throw new Error('EXPORT_FAILED');
    }
  }

  // 3. Desktop / Web standard Blob download
  triggerClassicBlobDownload(filename, content, mimeType);
  return { ok: true, method: 'blob' };
}
