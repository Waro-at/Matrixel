export const DESKTOP_WALLPAPER_STORAGE_KEY = 'matrixel_desktop_wallpaper_v1';
export const DESKTOP_KIOSK_ITEMS_STORAGE_KEY = 'matrixel_desktop_kiosk_items_v1';

export type DesktopPresetThemeId =
  | 'emerald-cosmos'
  | 'deep-ocean'
  | 'copper-nebula'
  | 'minimal-slate';

export interface DesktopWallpaperState {
  mode: 'preset' | 'custom' | 'easel';
  presetId: DesktopPresetThemeId;
  imageDataUrl?: string;
  easelMediaId?: string;
  easelPreviewUrl?: string;
  easelTitle?: string;
  dimPct: number;
  blurPx: number;
}

export interface DesktopKioskItem {
  id: string;
  kind: 'folder' | 'note' | 'shortcut-easel' | 'shortcut-whiteboard' | 'shortcut-todo' | 'terminal';
  name: string;
  content?: string;
  createdAt: number;
}

export const DEFAULT_WALLPAPER_STATE: DesktopWallpaperState = {
  mode: 'preset',
  presetId: 'emerald-cosmos',
  dimPct: 12,
  blurPx: 0,
};

/**
 * 4 Design-harmonische Hintergrund-Vorlagen:
 * Berechnen sich live per CSS color-mix() aus den Grund- & Akzentfarben
 * des jeweils aktiven Matrixel-Designs (Hell & Dunkel automatisch harmonisch!).
 */
const BASE_BG = 'var(--lumina-bg, var(--mx-app-bg, #0f1419))';
const SURF_BG = 'var(--lumina-surface, var(--mx-card-bg, #182028))';
const ACC_1 = 'var(--lumina-accent, #0ea5e9)';
const ACC_2 = 'var(--lumina-accent-2, var(--lumina-accent-hover, #38bdf8))';

export const PRESET_GRADIENTS: Record<DesktopPresetThemeId, string> = {
  // 1. Aura: Leuchtender Haupt- & Sekundär-Akzent des aktiven Designs
  'emerald-cosmos': [
    `radial-gradient(circle at 22% 20%, color-mix(in srgb, ${ACC_1} 34%, transparent), transparent 55%)`,
    `radial-gradient(circle at 80% 76%, color-mix(in srgb, ${ACC_2} 30%, transparent), transparent 58%)`,
    `linear-gradient(145deg, color-mix(in srgb, ${BASE_BG} 84%, ${ACC_1} 16%) 0%, ${BASE_BG} 52%, color-mix(in srgb, ${SURF_BG} 86%, ${ACC_2} 14%) 100%)`,
  ].join(', '),

  // 2. Tiefe: Ruhige Tiefen-Mischung aus Design-Basis & kühlem Gegenpol
  'deep-ocean': [
    `radial-gradient(circle at 76% 22%, color-mix(in srgb, ${ACC_2} 28%, transparent), transparent 52%)`,
    `radial-gradient(circle at 18% 80%, color-mix(in srgb, ${ACC_1} 22%, #6366f1 10%), transparent 56%)`,
    `linear-gradient(155deg, color-mix(in srgb, ${BASE_BG} 88%, #0f172a 12%) 0%, color-mix(in srgb, ${SURF_BG} 82%, ${ACC_2} 18%) 54%, ${BASE_BG} 100%)`,
  ].join(', '),

  // 3. Wärme: Design-Grundfarbe veredelt mit sanftem Bernstein-/Kupfer-Schimmer
  'copper-nebula': [
    `radial-gradient(circle at 26% 24%, color-mix(in srgb, ${ACC_1} 55%, #f59e0b 45%), transparent 58%)`,
    `radial-gradient(circle at 78% 76%, color-mix(in srgb, ${ACC_2} 45%, #e11d48 25%), transparent 60%)`,
    `linear-gradient(145deg, color-mix(in srgb, ${BASE_BG} 86%, #d97706 14%) 0%, color-mix(in srgb, ${SURF_BG} 88%, ${ACC_1} 12%) 52%, ${BASE_BG} 100%)`,
  ].join(', '),

  // 4. Schlicht / Pur: Seidenmatter Minimal-Verlauf exakt in den Design-Grundflächen
  'minimal-slate': [
    `radial-gradient(circle at 50% 0%, color-mix(in srgb, ${ACC_1} 12%, transparent), transparent 62%)`,
    `linear-gradient(160deg, ${BASE_BG} 0%, ${SURF_BG} 100%)`,
  ].join(', '),
};

export function getPresetDisplayMeta(isEn: boolean): Array<{ id: DesktopPresetThemeId; label: string }> {
  return [
    { id: 'emerald-cosmos', label: isEn ? 'Aura' : 'Aura' },
    { id: 'deep-ocean', label: isEn ? 'Depth' : 'Tiefe' },
    { id: 'copper-nebula', label: isEn ? 'Warmth' : 'Wärme' },
    { id: 'minimal-slate', label: isEn ? 'Pure' : 'Schlicht' },
  ];
}

const IDB_NAME = 'matrixel_desktop_kiosk_idb';
const IDB_STORE = 'wallpaper_blobs';
const IDB_CUSTOM_KEY = 'active_custom_wallpaper';

function openDesktopIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IDB open error'));
  });
}

export async function saveWallpaperDataUrlToIdb(dataUrl: string): Promise<void> {
  try {
    const db = await openDesktopIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(dataUrl, IDB_CUSTOM_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function loadWallpaperDataUrlFromIdb(): Promise<string | null> {
  try {
    const db = await openDesktopIdb();
    const val = await new Promise<string | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_CUSTOM_KEY);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return val;
  } catch {
    return null;
  }
}

export async function clearWallpaperDataUrlFromIdb(): Promise<void> {
  try {
    const db = await openDesktopIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_CUSTOM_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export function loadWallpaperConfig(): DesktopWallpaperState {
  if (typeof window === 'undefined') return DEFAULT_WALLPAPER_STATE;
  try {
    const raw = window.localStorage.getItem(DESKTOP_WALLPAPER_STORAGE_KEY);
    if (!raw) return DEFAULT_WALLPAPER_STATE;
    const parsed = JSON.parse(raw) as Partial<DesktopWallpaperState>;
    return {
      mode:
        parsed.mode === 'custom' || parsed.mode === 'easel' || parsed.mode === 'preset'
          ? parsed.mode
          : 'preset',
      presetId: parsed.presetId || 'emerald-cosmos',
      imageDataUrl: typeof parsed.imageDataUrl === 'string' ? parsed.imageDataUrl : undefined,
      easelMediaId: typeof parsed.easelMediaId === 'string' ? parsed.easelMediaId : undefined,
      easelPreviewUrl: typeof parsed.easelPreviewUrl === 'string' ? parsed.easelPreviewUrl : undefined,
      easelTitle: typeof parsed.easelTitle === 'string' ? parsed.easelTitle : undefined,
      dimPct: typeof parsed.dimPct === 'number' ? Math.max(0, Math.min(85, parsed.dimPct)) : 12,
      blurPx: typeof parsed.blurPx === 'number' ? Math.max(0, Math.min(24, parsed.blurPx)) : 0,
    };
  } catch {
    return DEFAULT_WALLPAPER_STATE;
  }
}

export function saveWallpaperConfig(next: DesktopWallpaperState): void {
  if (typeof window === 'undefined') return;
  try {
    const slim: DesktopWallpaperState = {
      ...next,
      imageDataUrl:
        next.imageDataUrl && next.imageDataUrl.length < 180_000 ? next.imageDataUrl : undefined,
    };
    window.localStorage.setItem(DESKTOP_WALLPAPER_STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // ignore quota errors
  }
}
