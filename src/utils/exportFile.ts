import { defaultMxDateiDialog } from '../modules/fileManager/MxDateiDialog';
import { defaultOsSpeicherortSpeicher } from '../core/os/storage/OsSpeicherortSpeicher';
import { defaultTabletHomeVaultAdapter, isNativeAndroidApp } from '../modules/fileManager/tabletHomeVaultAdapter';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { getFirebaseAuthHeaders } from '../firebase';

export interface MatrixelMediaPlugin {
  copyText?(options: { text: string }): Promise<{ ok?: boolean }>;
  readText?(): Promise<{ text?: string }>;
  captureWebView?(): Promise<{ dataUrl?: string }>;
  saveImage(options: { source: string; filename: string }): Promise<{ ok: boolean; uri?: string }>;
  saveFile(options: {
    base64Data?: string;
    content?: string;
    filename: string;
    mimeType?: string;
  }): Promise<{ ok: boolean; uri?: string }>;
}

const scopeAny = globalThis as unknown as { __matrixelMediaPluginInstance?: MatrixelMediaPlugin };
export const MatrixelMedia: MatrixelMediaPlugin = scopeAny.__matrixelMediaPluginInstance || (scopeAny.__matrixelMediaPluginInstance = registerPlugin<MatrixelMediaPlugin>('MatrixelMedia'));

export interface CrossPlatformExportResult {
  ok: boolean;
  cancelled?: boolean;
  method: 'native-downloads' | 'share' | 'server-bridge' | 'blob' | 'clipboard';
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
  content: Blob | string,
  mimeType: string
): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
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

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('DATA_URL_CONVERSION_FAILED'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FILE_READER_ERROR'));
    reader.readAsDataURL(blob);
  });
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

export type MatrixelHomeSaveRoom = string;

function showMatrixelHomeSavedToast(relPath: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  window.dispatchEvent(new CustomEvent("matrixel:files-changed"));
  try {
    const existing = document.getElementById("mx-home-save-toast");
    if (existing) existing.remove();
    const el = document.createElement("div");
    el.id = "mx-home-save-toast";
    el.textContent = `💾 Gespeichert in ~/Matrixel-Heimat/${relPath}`;
    el.style.cssText =
      "position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:9999;padding:8px 16px;border-radius:999px;font-size:12px;font-weight:600;background:rgba(15,23,42,0.9);color:#f8fafc;border:1px solid rgba(56,189,248,0.45);backdrop-filter:blur(12px);box-shadow:0 10px 30px rgba(0,0,0,0.35);pointer-events:none;";
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 2800);
  } catch {
    // ignore DOM toast errors
  }
}

export async function saveTextToMatrixelHome(
  content: string,
  filename: string,
  room: MatrixelHomeSaveRoom = "Dokumente"
): Promise<{ ok: boolean; relPath?: string }> {
  if (isAndroidOrNativeMobile()) return { ok: false };
  try {
    const res = await fetch("/api/files/save-to-room", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "Matrixel" },
      body: JSON.stringify({ room, fileName: filename, content }),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { ok?: boolean; relPath?: string };
    if (data?.ok && data.relPath) {
      showMatrixelHomeSavedToast(data.relPath);
      return { ok: true, relPath: data.relPath };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function saveBlobToMatrixelHome(
  blob: Blob,
  filename: string,
  room: MatrixelHomeSaveRoom = "Dokumente"
): Promise<{ ok: boolean; relPath?: string }> {
  if (isAndroidOrNativeMobile()) return { ok: false };
  try {
    const dataUrl = await blobToDataUrl(blob);
    const comma = dataUrl.indexOf(",");
    const dataBase64 = comma >= 0 ? dataUrl.slice(comma + 1) : "";
    if (!dataBase64) return { ok: false };
    const res = await fetch("/api/files/save-to-room", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "Matrixel" },
      body: JSON.stringify({ room, fileName: filename, dataBase64 }),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { ok?: boolean; relPath?: string };
    if (data?.ok && data.relPath) {
      showMatrixelHomeSavedToast(data.relPath);
      return { ok: true, relPath: data.relPath };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function exportFileCrossPlatform(
  filename: string,
  content: string,
  mimeType = 'application/json',
  targetRoom: MatrixelHomeSaveRoom = 'Dokumente'
): Promise<CrossPlatformExportResult> {
  // 0a. Auf Android-Tablet (>= 768px) zusätzlich automatisch ins passende Matrixel-Heimat-Zimmer spiegeln
  try {
    if (isNativeAndroidApp() && typeof window !== 'undefined' && window.innerWidth >= 768) {
      const tabletRoom = targetRoom.startsWith('Atelier') ? 'Atelier' : targetRoom.startsWith('Screenshots') ? 'Screenshots' : 'Dokumente';
      await defaultTabletHomeVaultAdapter.saveBinaryOrTextToRoom(tabletRoom, filename, { content, mimeType });
    }
  } catch {}

  // 0. Native Android (Capacitor): 1-tap direct save to Downloads/Matrixel without Share Sheet
  try {
    if (Capacitor.isNativePlatform()) {
      const result = await MatrixelMedia.saveFile({
        content,
        filename,
        mimeType,
      });
      if (result?.ok) {
        return { ok: true, method: 'native-downloads', savedOnDisk: true };
      }
    }
  } catch {
    // Fall back to Share Sheet / server-bridge / blob below
  }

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

  // 3. Matrixel-OS Dateimanager „Speichern unter…“ (0 weiße GTK-Systemfenster!)
  const saveChoice = await defaultMxDateiDialog.saveFile({
    title: 'Im Matrixel-Dateimanager speichern unter…',
    initialDir: targetRoom || 'Dokumente',
    defaultFileName: filename,
  });
  if (!saveChoice) {
    return { ok: false, cancelled: true, method: 'server-bridge' };
  }
  const homeSaved = await saveTextToMatrixelHome(content, saveChoice.fileName, saveChoice.dir);
  if (homeSaved.ok) {
    return { ok: true, method: 'server-bridge', savedOnDisk: true };
  }

  // 4. Web fallback Blob download
  triggerClassicBlobDownload(filename, content, mimeType);
  return { ok: true, method: 'blob' };
}

/**
 * Saves an already-resolved image Blob directly into the native Android gallery (Pictures/Matrixel)
 * via the MatrixelMedia Capacitor plugin.
 */
export async function saveImageBlobOnAndroidNative(
  blob: Blob,
  filename = 'matrixel-image.png'
): Promise<boolean> {
  const safeFilename = filename.trim() || 'matrixel-image.png';
  try {
    if (!Capacitor.isNativePlatform()) return false;
    const dataUrl = await blobToDataUrl(blob);
    try {
      if (typeof window !== 'undefined' && window.innerWidth >= 768) {
        const comma = dataUrl.indexOf(',');
        const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : '';
        const room = safeFilename.toLowerCase().includes('screen') || safeFilename.toLowerCase().includes('blatt') ? 'Screenshots' : 'Atelier';
        if (b64) await defaultTabletHomeVaultAdapter.saveBinaryOrTextToRoom(room, safeFilename, { dataBase64: b64, mimeType: blob.type || 'image/png' });
      }
    } catch {}
    const result = await MatrixelMedia.saveImage({
      source: dataUrl,
      filename: safeFilename,
    });
    return Boolean(result?.ok);
  } catch {
    return false;
  }
}

/**
 * Saves any attachment Blob directly on native Android:
 * - Raster images -> Android Gallery (Pictures/Matrixel), returns 'gallery'
 * - All other file types (PDF, JSON, ZIP, Audio, SVG, Markdown, CSV, TXT, Code, etc.)
 *   -> Downloads/Matrixel/, returns 'downloads'
 */
export async function saveAttachmentBlobOnAndroidNative(
  blob: Blob,
  filename = 'matrixel-datei',
  mimeType?: string
): Promise<'gallery' | 'downloads' | false> {
  const safeFilename = filename.trim() || 'matrixel-datei';
  const effectiveMime = (mimeType || blob.type || 'application/octet-stream').toLowerCase();
  try {
    if (!Capacitor.isNativePlatform()) return false;
    const dataUrl = await blobToDataUrl(blob);
    if (effectiveMime.startsWith('image/') && !effectiveMime.includes('svg')) {
      const result = await MatrixelMedia.saveImage({
        source: dataUrl,
        filename: safeFilename,
      });
      return result?.ok ? 'gallery' : false;
    }
    const result = await MatrixelMedia.saveFile({
      base64Data: dataUrl,
      filename: safeFilename,
      mimeType: effectiveMime,
    });
    return result?.ok ? 'downloads' : false;
  } catch {
    return false;
  }
}

/**
 * Direct cross-platform image saver:
 * - Native Capacitor (Android): converts blob:/relative URLs to data: URLs and saves directly via MatrixelMedia plugin.
 * - Web / Desktop: fetches image as Blob and triggers a clean browser download (with <a download> fallback).
 */
export async function saveImageCrossPlatform(
  imageSource: string,
  filename = 'matrixel-image.png'
): Promise<boolean> {
  const source = (imageSource || '').trim();
  if (!source) return false;

  const safeFilename = filename.trim() || 'matrixel-image.png';

  try {
    if (Capacitor.isNativePlatform()) {
      let resolvedSource = source;
      if (resolvedSource.startsWith('blob:') || resolvedSource.startsWith('/')) {
        const res = await fetch(resolvedSource);
        if (!res.ok) return false;
        const blob = await res.blob();
        resolvedSource = await blobToDataUrl(blob);
      }
      const result = await MatrixelMedia.saveImage({
        source: resolvedSource,
        filename: safeFilename,
      });
      return Boolean(result?.ok);
    }
  } catch {
    return false;
  }

  try {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    const blob = await res.blob();
    const dynamicDir = safeFilename.toLowerCase().includes('screenshot')
      ? defaultOsSpeicherortSpeicher.gibOrdner('screenshots')
      : defaultOsSpeicherortSpeicher.gibOrdner('atelier');
    const homeSaved = await saveBlobToMatrixelHome(blob, safeFilename, dynamicDir);
    if (homeSaved.ok) return true;
    triggerClassicBlobDownload(safeFilename, blob, blob.type || 'image/png');
    return true;
  } catch {
    try {
      const a = document.createElement('a');
      a.href = source;
      a.download = safeFilename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    } catch {
      return false;
    }
  }
}
