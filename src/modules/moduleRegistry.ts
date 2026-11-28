import { isNativeApp } from '../services/secureKeyStore';

export type MatrixelModuleId = 'conference' | 'workbench';

export interface EnabledModulesState {
  conference: boolean;
  workbench: boolean;
}

export interface MatrixelModuleMetadata {
  id: MatrixelModuleId;
  icon: string;
  nameDe: string;
  nameEn: string;
  descriptionDe: string;
  descriptionEn: string;
  platformBadgeDe: string;
  platformBadgeEn: string;
  hasDedicatedDb?: boolean;
}

const ENABLED_MODULES_STORAGE_KEY = 'matrixel_enabled_modules_v1';
const MODULE_CHANGE_EVENT = 'matrixel:modules-changed';

export const MATRIXEL_MODULES: ReadonlyArray<MatrixelModuleMetadata> = [
  {
    id: 'conference',
    icon: '🤝',
    nameDe: 'Konferenz- & P2P-Modul',
    nameEn: 'Conference & P2P Module',
    descriptionDe:
      'Steuert Mehrpersonen-Konferenzräume, P2P-Direktverbindungen und die Konferenz-Leiste im Header.',
    descriptionEn:
      'Controls multi-person conference rooms, direct P2P sync, and header conference controls.',
    platformBadgeDe: 'Desktop / Android / Web',
    platformBadgeEn: 'Desktop / Android / Web',
    hasDedicatedDb: false,
  },
  {
    id: 'workbench',
    icon: '🛠️',
    nameDe: 'Code-Werkbank & Entwickler-Gedächtnis',
    nameEn: 'Code Workbench & Developer Memory',
    descriptionDe:
      'Isolierte Quellcode- & Stenogramm-Datenbank mit Versionskontrolle, Symbol-Index und 2. Reiter im Gedächtnis-Inspektor.',
    descriptionEn:
      'Isolated source-code & stenogram database with version control, symbol index, and a dedicated tab in the Memory Inspector.',
    platformBadgeDe: 'Linux / Windows / Tablet',
    platformBadgeEn: 'Linux / Windows / Tablet',
    hasDedicatedDb: true,
  },
];

function isCompactPhoneViewport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const shortestSide = Math.min(window.innerWidth || 1024, window.innerHeight || 768);
    return isNativeApp() && shortestSide < 600;
  } catch {
    return false;
  }
}

export function getDefaultEnabledModules(): EnabledModulesState {
  // Desktop & large tablets default to both enabled; compact phones still allow enabling anytime
  return {
    conference: true,
    workbench: !isCompactPhoneViewport(),
  };
}

export function loadEnabledModules(): EnabledModulesState {
  const defaults = getDefaultEnabledModules();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(ENABLED_MODULES_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<EnabledModulesState> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      conference:
        typeof parsed.conference === 'boolean' ? parsed.conference : defaults.conference,
      workbench:
        typeof parsed.workbench === 'boolean' ? parsed.workbench : defaults.workbench,
    };
  } catch {
    return defaults;
  }
}

export function saveEnabledModules(next: EnabledModulesState): EnabledModulesState {
  const normalized: EnabledModulesState = {
    conference: Boolean(next.conference),
    workbench: Boolean(next.workbench),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        ENABLED_MODULES_STORAGE_KEY,
        JSON.stringify(normalized)
      );
    } catch {
      // Ignore storage quota errors
    }
    try {
      window.dispatchEvent(
        new CustomEvent<EnabledModulesState>(MODULE_CHANGE_EVENT, {
          detail: normalized,
        })
      );
    } catch {
      // Ignore event dispatch errors
    }
  }
  return normalized;
}

export function setModuleEnabled(
  moduleId: MatrixelModuleId,
  enabled: boolean
): EnabledModulesState {
  const current = loadEnabledModules();
  return saveEnabledModules({
    ...current,
    [moduleId]: Boolean(enabled),
  });
}

export function isModuleEnabled(moduleId: MatrixelModuleId): boolean {
  return loadEnabledModules()[moduleId];
}

export function subscribeModuleRegistryChange(
  listener: (state: EnabledModulesState) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<EnabledModulesState>).detail;
    listener(detail ?? loadEnabledModules());
  };
  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === ENABLED_MODULES_STORAGE_KEY) {
      listener(loadEnabledModules());
    }
  };
  window.addEventListener(MODULE_CHANGE_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(MODULE_CHANGE_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}
