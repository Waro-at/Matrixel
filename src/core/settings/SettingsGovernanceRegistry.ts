import type { AppSettings } from '../../types/chat';

export type SettingsDepthTier = 'living-room' | 'machine-room';

export type SettingsTrustPolicy = 'human-only' | 'ai-guided' | 'ai-reversible';

export type SettingsPresentationDock = 'panorama-rollo' | 'center';

export type SettingsSectionTab = 'engines' | 'behavior' | 'data' | 'conference';

export type SettingsBranchId =
  | 'appearance'
  | 'voice'
  | 'intelligence'
  | 'security'
  | 'storage'
  | 'modules'
  | 'conference';

export interface SettingsBranchNode {
  readonly id: SettingsBranchId;
  readonly group: 'trunk' | 'programs';
  readonly livingTitle: string;
  readonly hackerCode: string;
  readonly hackerTitle: string;
  readonly subtitle: string;
}

export interface SettingsCardDescriptor {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly tier: SettingsDepthTier;
  readonly trustPolicy: SettingsTrustPolicy;
  readonly tab: SettingsSectionTab;
  readonly branchId: SettingsBranchId;
  readonly spotId?: string;
  readonly keywords: readonly string[];
  readonly settingKeys?: readonly (keyof AppSettings)[];
}

export class SettingsGovernanceRegistry {
  private readonly cards = new Map<string, SettingsCardDescriptor>();
  private readonly branches = new Map<SettingsBranchId, SettingsBranchNode>();

  public constructor(
    initialBranches: readonly SettingsBranchNode[] = [],
    initialCards: readonly SettingsCardDescriptor[] = []
  ) {
    for (const branch of initialBranches) {
      this.branches.set(branch.id, branch);
    }
    for (const card of initialCards) {
      this.cards.set(card.id, card);
    }
  }

  public registerBranch(branch: SettingsBranchNode): void {
    this.branches.set(branch.id, branch);
  }

  public getBranches(group?: 'trunk' | 'programs'): SettingsBranchNode[] {
    const all = Array.from(this.branches.values());
    return group ? all.filter((b) => b.group === group) : all;
  }

  public register(card: SettingsCardDescriptor): void {
    this.cards.set(card.id, card);
  }

  public getAll(): SettingsCardDescriptor[] {
    return Array.from(this.cards.values());
  }

  public search(rawQuery: string): SettingsCardDescriptor[] {
    const tokens = rawQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return [];

    const scored: Array<{ card: SettingsCardDescriptor; score: number }> = [];
    for (const card of this.cards.values()) {
      const titleLower = card.title.toLowerCase();
      const summaryLower = card.summary.toLowerCase();
      const kwJoined = card.keywords.join(' ').toLowerCase();
      let score = 0;
      let allMatched = true;

      for (const tok of tokens) {
        let tokScore = 0;
        if (titleLower.includes(tok)) tokScore += 6;
        if (kwJoined.includes(tok)) tokScore += 4;
        if (summaryLower.includes(tok)) tokScore += 2;
        if (tokScore === 0) {
          allMatched = false;
          break;
        }
        score += tokScore;
      }

      if (allMatched && score > 0) {
        if (card.tier === 'living-room') score += 1;
        scored.push({ card, score });
      }
    }

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((entry) => entry.card);
  }

  public findBySettingKey(key: keyof AppSettings): SettingsCardDescriptor | undefined {
    for (const card of this.cards.values()) {
      if (card.settingKeys?.includes(key)) {
        return card;
      }
    }
    return undefined;
  }

  public isAiWriteAllowed(key: keyof AppSettings): boolean {
    const card = this.findBySettingKey(key);
    return card ? card.trustPolicy === 'ai-reversible' : false;
  }
}

export const CORE_SETTINGS_BRANCHES: readonly SettingsBranchNode[] = [
  {
    id: 'appearance',
    group: 'trunk',
    livingTitle: 'Aussehen & Atmosphäre',
    hackerCode: '0x01 // OPTICS',
    hackerTitle: 'THEME, PALETTE & DESIGN',
    subtitle: 'Licht, Farb-Seele, Design-Welt & Schriftweite',
  },
  {
    id: 'voice',
    group: 'trunk',
    livingTitle: 'Sprache & Klang',
    hackerCode: '0x02 // VOICE',
    hackerTitle: 'LOCALE, AUDIO & PROMPT',
    subtitle: '13 Sprachen, Vorlesen & KI-Persönlichkeit',
  },
  {
    id: 'intelligence',
    group: 'trunk',
    livingTitle: 'Meine KIs',
    hackerCode: '0x03 // CORES',
    hackerTitle: 'AI ENGINES & ROUTING',
    subtitle: 'Lokale Hardware-KIs, Cloud-Modelle & Schlüssel',
  },
  {
    id: 'security',
    group: 'trunk',
    livingTitle: 'Schutz & KI-Schloss',
    hackerCode: '0x04 // SHIELD',
    hackerTitle: 'ZERO-TRUST & PIN LOCK',
    subtitle: 'Gemüsegarten-Schutz, 🔒 Privat & App-Sperre',
  },
  {
    id: 'storage',
    group: 'trunk',
    livingTitle: 'Heimat-Ordner & Geräte',
    hackerCode: '0x05 // MOUNTS',
    hackerTitle: 'HOME FS, SYNC & VAULT',
    subtitle: '~/Matrixel-Heimat Heimatordner, Geräte-Sync & Tresor',
  },
  {
    id: 'modules',
    group: 'programs',
    livingTitle: 'Programme & Äste',
    hackerCode: 'MOD // ADDONS',
    hackerTitle: 'EXTENSION MODULES',
    subtitle: 'Atelier, Werkbank, Schreibtisch & neue KI-Apps',
  },
  {
    id: 'conference',
    group: 'programs',
    livingTitle: 'Konferenzraum',
    hackerCode: 'NET // P2P',
    hackerTitle: 'MULTI-AI & PEER ROOM',
    subtitle: 'Gemeinsamer E2EE-Raum für Menschen & KIs',
  },
];

export const CORE_SETTINGS_CARDS: readonly SettingsCardDescriptor[] = [
  {
    id: 'living.appearance',
    title: 'Hell / Dunkel, Farbpalette & Design-Welt',
    summary: 'Lichtstimmung, Neo-Aqua-Farben und alle 12 Design-Welten live wechseln',
    tier: 'living-room',
    trustPolicy: 'ai-reversible',
    tab: 'behavior',
    branchId: 'appearance',
    keywords: ['hell', 'dunkel', 'theme', 'design', 'aqua', 'glas', 'farbe', 'palette', 'matrix'],
    settingKeys: ['theme', 'palette', 'design'],
  },
  {
    id: 'living.zoom',
    title: 'Schriftgröße & Weite (Zoom)',
    summary: 'Lesbarkeit und Großzügigkeit für Wohnzimmer-Monitor, PC & Tablet',
    tier: 'living-room',
    trustPolicy: 'ai-reversible',
    tab: 'behavior',
    branchId: 'appearance',
    keywords: ['schrift', 'zoom', 'größe', 'lesbarkeit', 'text', 'weite', 'skalierung'],
    settingKeys: ['uiZoom'],
  },
  {
    id: 'living.language_voice',
    title: 'Sprache & Vorlesen',
    summary: '13 App-Sprachen, automatisches Vorlesen und Begrüßung',
    tier: 'living-room',
    trustPolicy: 'ai-reversible',
    tab: 'data',
    branchId: 'voice',
    spotId: 'set-data-lang',
    keywords: ['sprache', 'deutsch', 'englisch', 'stimme', 'vorlesen', 'audio', 'ton', 'klang'],
    settingKeys: ['autoSpeak', 'audioGreetingEnabled'],
  },
  {
    id: 'living.ai_source',
    title: 'Meine aktive KI-Quelle (Lokal vs. Cloud)',
    summary: 'Wählen, ob Matrixel lokal auf deiner Hardware oder in der Cloud denkt',
    tier: 'living-room',
    trustPolicy: 'ai-guided',
    tab: 'engines',
    branchId: 'intelligence',
    spotId: 'set-engines-overview',
    keywords: ['ki', 'quelle', 'lokal', 'cloud', 'modell', 'standard', 'profil'],
    settingKeys: ['activeProfileId'],
  },
  {
    id: 'security.app_lock',
    title: 'App-Sperre, PIN & KI-Schloss-Regel',
    summary: 'Zugangsschutz und Gemüsegarten-Regel (🔒 Privat bleibt immer KI-sicher)',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'security',
    keywords: ['pin', 'sperre', 'schloss', 'passwort', 'sicherheit', 'privat', 'schutz', 'lock'],
  },
  {
    id: 'storage.home_folder',
    title: 'Heimat-Ordner wählen (~/Matrixel-Heimat)',
    summary: 'Dein zentraler Matrixel-Ordner inkl. 🔒 Privat-Schutz & Hacker-Mounts',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'storage',
    keywords: ['ordner', 'heimat', 'pfad', 'dateien', 'linux', 'matrixel', 'mount', 'verzeichnis'],
  },
  {
    id: 'machine.cloud_keys',
    title: 'Cloud-KIs & API-Schlüssel (Gemini / OpenRouter)',
    summary: 'API-Keys, Modellkatalog und Cloud-Verbindung im Cockpit verwalten',
    tier: 'machine-room',
    trustPolicy: 'human-only',
    tab: 'engines',
    branchId: 'intelligence',
    spotId: 'set-engines-overview',
    keywords: ['api', 'key', 'schlüssel', 'gemini', 'openrouter', 'cloud', 'token'],
    settingKeys: ['enabledCloudModels', 'customCloudModels', 'hiddenCloudModels'],
  },
  {
    id: 'machine.local_ollama',
    title: 'Lokale KI-Motoren (Ollama / LM Studio / GPU)',
    summary: 'Lokale Endpunkte, Port 11434, Kontextfenster und Hardware-Modelle',
    tier: 'machine-room',
    trustPolicy: 'ai-guided',
    tab: 'engines',
    branchId: 'intelligence',
    spotId: 'set-engines-overview',
    keywords: ['ollama', 'lm studio', 'lokal', 'gpu', 'vram', 'port', '11434', 'qwen'],
  },
  {
    id: 'machine.behavior_prompt',
    title: 'System-Prompt, Denktiefe & Bild-KI',
    summary: 'Charakter der KI, Thinking-Modus und Hintergrund-Helfer',
    tier: 'machine-room',
    trustPolicy: 'ai-guided',
    tab: 'behavior',
    branchId: 'voice',
    spotId: 'set-behavior-overview',
    keywords: ['prompt', 'systemprompt', 'denken', 'thinking', 'temperatur', 'vision'],
    settingKeys: ['thinkingLevel', 'thinkingMode', 'systemPrompt', 'utilityModel'],
  },
  {
    id: 'machine.sync_vault',
    title: 'Geräte-Synchronisation & Tresor-Backup',
    summary: 'Verschlüsselter Sync (PC ↔ Pi ↔ Tablet) sowie JSON-Export & Import',
    tier: 'machine-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'storage',
    spotId: 'set-data-overview',
    keywords: ['sync', 'supabase', 'cloud', 'tablet', 'handy', 'backup', 'export', 'import', 'tresor'],
    settingKeys: ['syncMode'],
  },
  {
    id: 'programs.modules',
    title: 'Erweiterungs-Programme (Atelier, Werkbank, Konferenz)',
    summary: 'Module als wachsende Äste im Baum ein- oder ausschalten',
    tier: 'living-room',
    trustPolicy: 'ai-reversible',
    tab: 'data',
    branchId: 'modules',
    spotId: 'set-data-modules',
    keywords: ['modul', 'programme', 'werkbank', 'atelier', 'konferenz', 'äste', 'addon'],
  },
  {
    id: 'programs.conference',
    title: 'Konferenzraum (Multi-KI & Gäste)',
    summary: 'Raum-Code und Teilnehmer für Live-Konferenzen verwalten',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'conference',
    branchId: 'conference',
    keywords: ['konferenz', 'raum', 'p2p', 'gäste', 'team', 'mehrere'],
  },
];

export const defaultSettingsRegistry = new SettingsGovernanceRegistry(
  CORE_SETTINGS_BRANCHES,
  CORE_SETTINGS_CARDS
);

export function mapLegacyTabToBranch(tab: SettingsSectionTab): SettingsBranchId {
  switch (tab) {
    case 'engines':
      return 'intelligence';
    case 'behavior':
      return 'appearance';
    case 'data':
      return 'storage';
    case 'conference':
      return 'conference';
    default:
      return 'appearance';
  }
}
