import type { AppSettings } from '../../types/chat';
import type { SettingsPresentationDock } from './SettingsGovernanceRegistry';

export interface SettingsChangeEntry {
  readonly id: string;
  readonly timestamp: number;
  readonly actor: 'human' | 'ai-guided';
  readonly label: string;
  readonly previousPatch: Partial<AppSettings>;
  readonly nextPatch: Partial<AppSettings>;
}

const SETTING_HUMAN_LABELS: Partial<Record<keyof AppSettings, string>> = {
  theme: 'Hell / Dunkel',
  palette: 'Farbpalette',
  design: 'Design-Paket',
  settingsViewMode: 'Menü-Ansicht (Wohnzimmer / Cockpit)',
  uiMode: 'Matrixel-Oberflächenmodus',
  uiZoom: 'Schriftgröße & Weite',
  thinkingLevel: 'Denktiefe',
  thinkingMode: 'Denk-Modus',
  utilityModel: 'Hintergrund-Helfer-KI',
  searchGuardModel: 'Such-Wächter-KI',
  workbenchMaintenanceModel: 'Werkbank-Pflege-KI',
  systemPrompt: 'KI-Grundcharakter (System-Prompt)',
  activeProfileId: 'Aktive KI-Quelle',
  autoSpeak: 'Automatisches Vorlesen',
  audioGreetingEnabled: 'Audio-Begrüßung',
  syncMode: 'Synchronisations-Modus',
};

const STORAGE_KEY = 'matrixel.settings.changeJournal.v1';
const DOCK_STORAGE_KEY = 'matrixel.settings.dockMode.v2';
const ROLLO_HEIGHT_KEY = 'matrixel.settings.rolloHeightVh.v1';
const MAX_ENTRIES = 15;

export class SettingsChangeJournal {
  private readonly storageKey: string;

  public constructor(storageKey: string = STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  public loadEntries(): SettingsChangeEntry[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is SettingsChangeEntry =>
          Boolean(item && typeof item.id === 'string' && item.previousPatch)
      );
    } catch {
      return [];
    }
  }

  public recordSettingPatch(
    currentSettings: AppSettings,
    nextPatch: Partial<AppSettings>,
    actor: 'human' | 'ai-guided' = 'human'
  ): SettingsChangeEntry | null {
    const changedKeys = (Object.keys(nextPatch) as Array<keyof AppSettings>).filter(
      (k) => currentSettings[k] !== nextPatch[k]
    );
    if (changedKeys.length === 0) return null;

    const previousPatch: Partial<AppSettings> = {};
    const cleanNextPatch: Partial<AppSettings> = {};
    for (const key of changedKeys) {
      (previousPatch as Record<string, unknown>)[key] = currentSettings[key];
      (cleanNextPatch as Record<string, unknown>)[key] = nextPatch[key];
    }

    const label = changedKeys
      .map((k) => SETTING_HUMAN_LABELS[k] ?? String(k))
      .join(', ');

    const entry: SettingsChangeEntry = {
      id: `chg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      actor,
      label,
      previousPatch,
      nextPatch: cleanNextPatch,
    };

    const existing = this.loadEntries();
    const updated = [entry, ...existing].slice(0, MAX_ENTRIES);
    this.saveEntries(updated);
    return entry;
  }

  public popLatest(): SettingsChangeEntry | null {
    const existing = this.loadEntries();
    if (existing.length === 0) return null;
    const [latest, ...rest] = existing;
    this.saveEntries(rest);
    return latest;
  }

  public loadDockMode(): SettingsPresentationDock {
    if (typeof window === 'undefined') return 'panorama-rollo';
    try {
      const val = window.localStorage.getItem(DOCK_STORAGE_KEY);
      if (val === 'panorama-rollo' || val === 'center') {
        return val;
      }
      return 'panorama-rollo';
    } catch {
      return 'panorama-rollo';
    }
  }

  public saveDockMode(mode: SettingsPresentationDock): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(DOCK_STORAGE_KEY, mode);
    } catch {
      // Ignore storage failures
    }
  }

  public loadRolloHeightVh(): number {
    if (typeof window === 'undefined') return 78;
    try {
      const raw = Number(window.localStorage.getItem(ROLLO_HEIGHT_KEY));
      if (Number.isFinite(raw) && raw >= 42 && raw <= 94) {
        return Math.round(raw);
      }
      return 78;
    } catch {
      return 78;
    }
  }

  public saveRolloHeightVh(vh: number): void {
    if (typeof window === 'undefined') return;
    try {
      const clamped = Math.min(94, Math.max(42, Math.round(vh)));
      window.localStorage.setItem(ROLLO_HEIGHT_KEY, String(clamped));
    } catch {
      // Ignore storage failures
    }
  }

  private saveEntries(entries: SettingsChangeEntry[]): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify(entries));
    } catch {
      // Ignore quota errors
    }
  }
}

export const defaultSettingsJournal = new SettingsChangeJournal();
