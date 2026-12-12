import { isNativeApp } from '../services/secureKeyStore';

export type MatrixelModuleId = 'conference' | 'workbench' | 'easel' | 'inspector';

export interface EnabledModulesState {
  conference: boolean;
  workbench: boolean;
  easel: boolean;
  inspector: boolean;
}

export interface MatrixelModuleMetadata { id: MatrixelModuleId; icon: string; nameKey: string; descriptionKey: string; platformBadgeKey: string; hasDedicatedDb?: boolean; }

const ENABLED_MODULES_STORAGE_KEY = 'matrixel_enabled_modules_v1';
const MODULE_CHANGE_EVENT = 'matrixel:modules-changed';

export const MATRIXEL_MODULES: ReadonlyArray<MatrixelModuleMetadata> = [
  { id: 'conference', icon: '🤝', nameKey: 'module.conference.name', descriptionKey: 'module.conference.description', platformBadgeKey: 'module.conference.platformBadge', hasDedicatedDb: false },
  { id: 'workbench', icon: '🛠️', nameKey: 'module.workbench.name', descriptionKey: 'module.workbench.description', platformBadgeKey: 'module.workbench.platformBadge', hasDedicatedDb: true },
  { id: 'easel', icon: '🎨', nameKey: 'module.easel.name', descriptionKey: 'module.easel.description', platformBadgeKey: 'module.easel.platformBadge', hasDedicatedDb: true },
  { id: 'inspector', icon: '🎯', nameKey: 'module.inspector.name', descriptionKey: 'module.inspector.description', platformBadgeKey: 'module.inspector.platformBadge', hasDedicatedDb: false },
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
    easel: true,
    inspector: !isNativeApp(),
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
      easel:
        typeof parsed.easel === 'boolean' ? parsed.easel : defaults.easel,
      inspector:
        typeof parsed.inspector === 'boolean' ? parsed.inspector : defaults.inspector,
    };
  } catch {
    return defaults;
  }
}

export function saveEnabledModules(next: EnabledModulesState): EnabledModulesState {
  const normalized: EnabledModulesState = {
    conference: Boolean(next.conference),
    workbench: Boolean(next.workbench),
    easel: Boolean(next.easel),
    inspector: Boolean(next.inspector),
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
