export interface ComposerWarnerPrefs { archive: boolean; web: boolean; workbench: boolean; thinking: boolean; }
const STORAGE_KEY = 'matrixel_composer_warners_v1';
const EVENT_NAME = 'matrixel-warners-change';
export function loadComposerWarnerPrefs(): ComposerWarnerPrefs {
  const defaults: ComposerWarnerPrefs = { archive: true, web: true, workbench: true, thinking: true };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw);
    return { archive: p?.archive !== false, web: p?.web !== false, workbench: p?.workbench !== false, thinking: p?.thinking !== false };
  } catch { return defaults; }
}
export function updateComposerWarnerPrefs(patch: Partial<ComposerWarnerPrefs>): ComposerWarnerPrefs {
  const next = { ...loadComposerWarnerPrefs(), ...patch };
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
  return next;
}
export function subscribeComposerWarnerPrefs(cb: (prefs: ComposerWarnerPrefs) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const h = () => cb(loadComposerWarnerPrefs());
  window.addEventListener(EVENT_NAME, h);
  window.addEventListener('storage', h);
  return () => { window.removeEventListener(EVENT_NAME, h); window.removeEventListener('storage', h); };
}
