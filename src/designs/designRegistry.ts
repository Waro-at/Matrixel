import type { BuiltInDesignId, DesignId, DesignManifest } from './designTypes';
import { studioDesign } from './packs/studio';
import { minimalDesign } from './packs/minimal';
import { sculptedDesign } from './packs/sculpted';
import { shadowDesign } from './packs/shadow';
import { glassDesign } from './packs/glass';
import { paperDesign } from './packs/paper';
import { steampunkDesign } from './packs/steampunk';
import { winxpDesign } from './packs/winxp';
import { retro95Design } from './packs/retro95';
import { legoDesign } from './packs/lego';
import { cosmosDesign } from './packs/cosmos';
import { matrixDesign } from './packs/matrix';

export const CUSTOM_DESIGNS_STORAGE_KEY = 'matrixel.customDesigns.v1';

export const BUILT_IN_ID_LIST: BuiltInDesignId[] = [
  'studio',
  'minimal',
  'sculpted',
  'shadow',
  'glass',
  'paper',
  'steampunk',
  'winxp',
  'retro95',
  'lego',
  'cosmos',
  'matrix',
];

export const BUILT_IN_DESIGNS: DesignManifest[] = [
  studioDesign,
  minimalDesign,
  sculptedDesign,
  shadowDesign,
  glassDesign,
  paperDesign,
  steampunkDesign,
  winxpDesign,
  retro95Design,
  legoDesign,
  cosmosDesign,
  matrixDesign,
];

export function loadCustomDesigns(): DesignManifest[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_DESIGNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((d) => d && typeof d.id === 'string' && d.fallbackName);
  } catch {
    return [];
  }
}

export function getAllAvailableDesigns(): DesignManifest[] {
  return [...BUILT_IN_DESIGNS, ...loadCustomDesigns()];
}

export function applyActiveDesignToDom(designId?: DesignId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const all = getAllAvailableDesigns();
  const found = all.find((d) => d.id === designId) || studioDesign;
  const baseId: BuiltInDesignId = BUILT_IN_ID_LIST.includes(found.id as BuiltInDesignId)
    ? (found.id as BuiltInDesignId)
    : (found.extends || 'studio');

  root.setAttribute('data-design', baseId);
  root.setAttribute('data-design-id', found.id);
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem('matrixel_palette_override') === '1') {
      root.setAttribute('data-palette-override', 'true');
    } else {
      root.removeAttribute('data-palette-override');
    }
  } catch {
    // ignore storage errors
  }

  let styleEl = document.getElementById('matrixel-custom-design-vars') as HTMLStyleElement | null;
  if (found.tokens || found.darkTokens || found.customCss) {
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'matrixel-custom-design-vars';
      document.head.appendChild(styleEl);
    }
    const lightVars = Object.entries(found.tokens || {})
      .filter(([k]) => k.startsWith('--mx-'))
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');
    const darkVars = Object.entries(found.darkTokens || {})
      .filter(([k]) => k.startsWith('--mx-'))
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');
    styleEl.textContent = [
      lightVars ? `html[data-design-id="${found.id}"] {\n${lightVars}\n}` : '',
      darkVars ? `html.dark[data-design-id="${found.id}"] {\n${darkVars}\n}` : '',
      found.customCss || '',
    ].join('\n');
  } else if (styleEl) {
    styleEl.textContent = '';
  }
}

export function exportDesignTemplateJson(activeDesignId?: DesignId): string {
  const base: BuiltInDesignId = BUILT_IN_ID_LIST.includes(activeDesignId as BuiltInDesignId)
    ? (activeDesignId as BuiltInDesignId)
    : 'studio';
  const template: DesignManifest = {
    id: 'mein-eigenes-design',
    schemaVersion: 1,
    icon: '✨',
    fallbackName: 'Mein Matrixel-Design',
    fallbackSubtitle: 'Eigenes austauschbares Design-Paket',
    author: 'Matrixel Studio',
    extends: base,
    capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
    tokens: {
      '--mx-font-sans': "'Plus Jakarta Sans', Inter, system-ui, sans-serif",
      '--mx-font-mono': "'JetBrains Mono', ui-monospace, monospace",
      '--mx-card-fg': '#111827',
      '--mx-text-muted': 'rgba(17, 24, 39, 0.65)',
      '--mx-input-bg': '#ffffff',
      '--mx-input-fg': '#111827',
      '--mx-selection-bg': 'rgba(14, 165, 233, 0.26)',
      '--mx-selection-fg': '#0f172a',
      '--mx-focus-ring': 'rgba(14, 165, 233, 0.48)',
      '--mx-tooltip-bg': 'rgba(255, 255, 255, 0.96)',
      '--mx-tooltip-fg': '#111827',
      '--mx-tooltip-border': 'rgba(14, 165, 233, 0.35)',
      '--mx-tooltip-radius': '12px',
      '--mx-radius-card': '16px',
      '--mx-radius-modal': '20px',
      '--mx-radius-btn': '14px',
      '--mx-radius-icon': '14px',
      '--mx-border-width': '1px',
      '--mx-modal-shadow': '0 22px 52px -12px rgba(15, 23, 42, 0.26)',
      '--mx-menu-bg': 'var(--lumina-surface-elevated)',
      '--mx-menu-border': '1px solid rgba(148, 163, 184, 0.24)',
      '--mx-menu-radius': '18px',
      '--mx-menu-shadow': '0 16px 38px -8px rgba(15, 23, 42, 0.22)',
      '--mx-menu-gap': '2px',
      '--mx-menuitem-bg': 'transparent',
      '--mx-menuitem-border': '0px solid transparent',
      '--mx-menuitem-radius': '12px',
      '--mx-menuitem-shadow': 'none',
      '--mx-hdr-btn-bg': 'transparent',
      '--mx-hdr-btn-border': '0px solid transparent',
      '--mx-hdr-btn-shadow': 'none',
      '--mx-fs-grid-gap': '16px',
      '--mx-fs-tile-radius': '14px',
    },
    darkTokens: {
      '--mx-card-fg': '#f3f4f6',
      '--mx-text-muted': 'rgba(243, 244, 246, 0.68)',
      '--mx-input-bg': '#161b22',
      '--mx-input-fg': '#f3f4f6',
      '--mx-selection-bg': 'rgba(56, 189, 248, 0.35)',
      '--mx-selection-fg': '#ffffff',
      '--mx-tooltip-bg': 'rgba(22, 27, 34, 0.96)',
      '--mx-tooltip-fg': '#f3f4f6',
    },
    customCss: '/* Eigene Regeln für Shell, Atelier, Code-Editor (.mx-code-stage) oder Dateisystem (.mx-fs-tile) */',
  };
  return JSON.stringify(template, null, 2);
}

export function importCustomDesignFromJson(jsonText: string): DesignManifest {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string') {
    throw new Error('Ungültige Design-Datei (id fehlt).');
  }
  const cleanId = parsed.id.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-') || ('custom-' + Date.now());
  if (BUILT_IN_DESIGNS.some((b) => b.id === cleanId)) {
    parsed.id = cleanId + '-custom';
  } else {
    parsed.id = cleanId;
  }
  const manifest: DesignManifest = {
    id: parsed.id,
    schemaVersion: 1,
    icon: typeof parsed.icon === 'string' ? parsed.icon.slice(0, 4) : '✨',
    fallbackName: String(parsed.fallbackName || parsed.name || parsed.id).slice(0, 40),
    fallbackSubtitle: String(parsed.fallbackSubtitle || parsed.subtitle || 'Eigenes Design').slice(0, 60),
    extends: BUILT_IN_ID_LIST.includes(parsed.extends) ? parsed.extends : 'studio',
    capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
    tokens: parsed.tokens && typeof parsed.tokens === 'object' ? parsed.tokens : undefined,
    darkTokens: parsed.darkTokens && typeof parsed.darkTokens === 'object' ? parsed.darkTokens : undefined,
    customCss: typeof parsed.customCss === 'string' ? parsed.customCss : undefined,
  };
  const existing = loadCustomDesigns().filter((d) => d.id !== manifest.id);
  existing.push(manifest);
  window.localStorage.setItem(CUSTOM_DESIGNS_STORAGE_KEY, JSON.stringify(existing));
  return manifest;
}

export function deleteCustomDesign(id: string): void {
  const next = loadCustomDesigns().filter((d) => d.id !== id);
  window.localStorage.setItem(CUSTOM_DESIGNS_STORAGE_KEY, JSON.stringify(next));
}
