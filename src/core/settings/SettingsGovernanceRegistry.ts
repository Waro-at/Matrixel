import type { AppSettings } from '../../types/chat';

export type SettingsDepthTier = 'living-room' | 'machine-room';
export type SettingsTrustPolicy = 'human-only' | 'ai-guided' | 'ai-reversible';
export type SettingsPresentationDock = 'panorama-rollo' | 'center';
export type SettingsSectionTab = 'engines' | 'behavior' | 'data' | 'conference';
export type SettingsBranchGroup = 'personal' | 'machine' | 'programs';

export type SettingsBranchId =
  | 'account'
  | 'appearance'
  | 'voice'
  | 'users'
  | 'network'
  | 'intelligence'
  | 'storage'
  | 'system'
  | 'modules'
  | 'conference';

export interface SettingsBranchNode {
  readonly id: SettingsBranchId;
  readonly group: SettingsBranchGroup;
  readonly adminOnly?: boolean;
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

  public getBranches(group?: SettingsBranchGroup | 'trunk'): SettingsBranchNode[] {
    const all = Array.from(this.branches.values());
    if (!group) return all;
    if (group === 'trunk') {
      return all.filter((b) => b.group === 'personal' || b.group === 'machine');
    }
    return all.filter((b) => b.group === group);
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
  // BEREICH 1: ICH & MEINE WELT (Persönlich)
  {
    id: 'account',
    group: 'personal',
    livingTitle: 'Mein Konto & Schlüssel',
    hackerCode: '0x01 // IDENTITY',
    hackerTitle: 'PROFILE, E2EE KEYS & PIN',
    subtitle: 'Profil, 2-Schlüssel-E2EE/P2P-Passwort & App-PIN',
  },
  {
    id: 'appearance',
    group: 'personal',
    livingTitle: 'Aussehen & Atmosphäre',
    hackerCode: '0x02 // OPTICS',
    hackerTitle: 'THEME, PALETTE & DESIGN',
    subtitle: 'Licht, 12 Design-Welten, Farb-Seele & Zoom',
  },
  {
    id: 'voice',
    group: 'personal',
    livingTitle: 'Stimme, Sprache & Charakter',
    hackerCode: '0x03 // VOICE',
    hackerTitle: 'LOCALE, AUDIO & PERSONA',
    subtitle: '13 Sprachen, Vorlesen & persönlicher KI-Stil',
  },

  // BEREICH 2: HAUS, NETZ & MASCHINE (OS & Admin)
  {
    id: 'users',
    group: 'machine',
    adminOnly: true,
    livingTitle: 'Benutzer & Linux-Räume',
    hackerCode: '0x04 // USERS',
    hackerTitle: 'LINUX CHMOD 700 & ROLES',
    subtitle: 'Walter, Romana, Kind & Gast · 👤 Mein Raum / 🏠 Gemeinsam',
  },
  {
    id: 'network',
    group: 'machine',
    adminOnly: true,
    livingTitle: 'Verbindungen & Netzwerk',
    hackerCode: '0x05 // NETWORK',
    hackerTitle: 'HOME SERVER, TAILSCALE & CLOUD',
    subtitle: '🍓 Heim-Server, 🌍 Tailscale, SSH, Kopplung & Cloud',
  },
  {
    id: 'intelligence',
    group: 'machine',
    adminOnly: true,
    livingTitle: 'KI-Motoren & Rollen',
    hackerCode: '0x06 // CORES',
    hackerTitle: 'OLLAMA GPU, CLOUD KEYS & ROLES',
    subtitle: 'Lokale GPU-KIs, API-Keys, Bild-Atelier & Rollen',
  },
  {
    id: 'storage',
    group: 'machine',
    adminOnly: true,
    livingTitle: 'Speicher, Mounts & KI-Schloss',
    hackerCode: '0x07 // STORAGE',
    hackerTitle: 'HOME FS, MOUNTS & AI-LOCK',
    subtitle: '~/Matrixel-Heimat, 🔒 Privat-Gesetz & Über-Gedächtnis',
  },
  {
    id: 'system',
    group: 'machine',
    adminOnly: true,
    livingTitle: 'Sicherung, Hardware & System',
    hackerCode: '0x08 // SYSTEM',
    hackerTitle: 'VAULT BACKUP, HEALTH & POWER',
    subtitle: 'Tresor-Export, 14-Tage-Backup, Recovery & ⏻ Power',
  },

  // BEREICH 3: WACHSENDE ÄSTE (Werkzeuge & eigene Apps)
  {
    id: 'modules',
    group: 'programs',
    livingTitle: 'Werkzeuge & Eigene Apps',
    hackerCode: 'MOD // APPS',
    hackerTitle: 'MODULES & .MXAPP CAPSULES',
    subtitle: 'Atelier, Skizze, Werkbank, Schreibtisch & .mxapp',
  },
  {
    id: 'conference',
    group: 'programs',
    livingTitle: 'Konferenz & Direkt-Funk',
    hackerCode: 'NET // P2P',
    hackerTitle: 'LIVE P2P & MULTI-AI ROOM',
    subtitle: 'Gemeinsamer Live-Raum für Menschen & KIs',
  },
];

export const CORE_SETTINGS_CARDS: readonly SettingsCardDescriptor[] = [
  {
    id: 'account.e2ee_keys',
    title: 'E2EE- & P2P-Tresor-Passwort (2-Schlüssel-Schutz)',
    summary: 'Persönlicher Schlüssel für Mein Raum & Haus-Schlüssel für 🏠 Gemeinsam',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'account',
    keywords: ['e2ee', 'p2p', 'passwort', 'schlüssel', 'tresor', 'verschlüsselung', 'key', 'geheim'],
  },
  {
    id: 'account.profile_pin',
    title: 'Mein Profilbild, Name & App-Sperre (PIN)',
    summary: 'Avatar, Rufname und persönliche PIN-Sperre einstellen',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'account',
    keywords: ['profil', 'name', 'avatar', 'bild', 'pin', 'sperre', 'lock', 'konto'],
  },
  {
    id: 'living.appearance',
    title: 'Hell / Dunkel, Farbpalette & 12 Design-Welten',
    summary: 'Lichtstimmung, Farb-Seele, Schriftgröße und Design-Pakete wechseln',
    tier: 'living-room',
    trustPolicy: 'ai-reversible',
    tab: 'behavior',
    branchId: 'appearance',
    keywords: ['hell', 'dunkel', 'theme', 'design', 'farbe', 'palette', 'schrift', 'zoom'],
    settingKeys: ['theme', 'palette', 'design', 'uiZoom'],
  },
  {
    id: 'living.language_voice',
    title: 'Sprache, Stimme & persönlicher KI-Charakter',
    summary: '13 App-Sprachen, Vorlesen, System-Prompt und Denktiefe',
    tier: 'living-room',
    trustPolicy: 'ai-reversible',
    tab: 'behavior',
    branchId: 'voice',
    spotId: 'set-data-lang',
    keywords: ['sprache', 'stimme', 'vorlesen', 'audio', 'prompt', 'charakter', 'thinking', 'piper', 'whisper'],
    settingKeys: ['autoSpeak', 'audioGreetingEnabled', 'systemPrompt', 'thinkingMode'],
  },
  {
    id: 'os.users_rooms',
    title: 'Benutzerverwaltung & Linux-Räume (chmod 700)',
    summary: 'Walter, Romana, Kind/Junior & Gast verwalten · 👤 Mein Raum vs. 🏠 Gemeinsam',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'users',
    keywords: ['benutzer', 'user', 'linux', 'romana', 'walter', 'kind', 'gast', 'gemeinsam', 'chmod', 'rolle'],
  },
  {
    id: 'network.connections',
    title: 'Verbindungen & Netzwerk (🍓 Heim-Server, Tailscale & Cloud)',
    summary: 'Alle IPs zentral: Raspberry-Pi WLAN, Tailscale-Roaming, SSH, Tablet-Kopplung & Cloud',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'network',
    spotId: 'set-network-overview',
    keywords: ['ip', 'netzwerk', 'raspberry', 'server', 'tailscale', 'wlan', 'ssh', 'sync', 'supabase', 'cloud', 'tablet', 'kopplung'],
    settingKeys: ['syncMode'],
  },
  {
    id: 'machine.ai_cores',
    title: 'KI-Motoren, API-Schlüssel, Ollama-GPU & Bild-Atelier-Server',
    summary: 'Lokale Ollama-Modelle, Gemini/OpenRouter-Keys, KI-Rollen & lokaler Bild-Server',
    tier: 'living-room',
    trustPolicy: 'ai-guided',
    tab: 'engines',
    branchId: 'intelligence',
    spotId: 'set-engines-overview',
    keywords: ['ki', 'ollama', 'gpu', 'gemini', 'openrouter', 'api', 'key', 'modell', 'upscaling', 'atelier'],
    settingKeys: ['activeProfileId', 'enabledCloudModels'],
  },
  {
    id: 'storage.home_folder',
    title: 'Speicher, Heimat-Ordner, Mounts & 🔒 KI-Schloss',
    summary: '~/Matrixel-Heimat, Gemüsegarten-/Zero-Trust-Regel & 🔒 Privat-Schutz',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'storage',
    keywords: ['ordner', 'heimat', 'pfad', 'dateien', 'mount', 'schloss', 'privat', 'zero-trust', 'gedächtnis'],
  },
  {
    id: 'system.backup_power',
    title: 'Tresor-Backup, Einstellungen-Export, Hardware & ⏻ Neustart/Ausschalten',
    summary: 'Chats & Einstellungen sichern, CPU/RAM/SSD prüfen, Raspberry/PC sauber herunterfahren',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'data',
    branchId: 'system',
    spotId: 'set-data-overview',
    keywords: ['backup', 'export', 'import', 'tresor', 'sicherung', 'neustart', 'ausschalten', 'reboot', 'power', 'hardware', 'recovery'],
  },
  {
    id: 'programs.modules',
    title: 'Werkzeuge, Äste & eigene .mxapp-Programme',
    summary: 'Bild-Atelier, Skizzenatelier, Werkbank, Schreibtisch & eigene KI-Apps schalten',
    tier: 'living-room',
    trustPolicy: 'ai-reversible',
    tab: 'data',
    branchId: 'modules',
    spotId: 'set-data-modules',
    keywords: ['modul', 'programme', 'werkbank', 'atelier', 'skizze', 'äste', 'mxapp', 'apps'],
  },
  {
    id: 'programs.conference',
    title: 'Konferenzraum & P2P-Direktfunk',
    summary: 'Raum-Code und Teilnehmer für gemeinsame Live-Gespräche',
    tier: 'living-room',
    trustPolicy: 'human-only',
    tab: 'conference',
    branchId: 'conference',
    keywords: ['konferenz', 'raum', 'p2p', 'gäste', 'team'],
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
      return 'network';
    case 'conference':
      return 'conference';
    default:
      return 'account';
  }
}
