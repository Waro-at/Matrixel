import { defaultKiOrchesterRegistry } from '../orchester/KiOrchesterRegistry';
import { defaultFileManagerClient } from '../../modules/fileManager/fileManagerClient';
import { defaultOsZustandsClient } from '../os/storage/OsZustandsClient';
import { translateGlobal } from '../../i18n/LanguageContext';
import { defaultOsBenutzerDomain } from '../os/OsBenutzerDomain';
import { defaultOsLinuxWerkzeugeClient } from '../os/OsLinuxWerkzeugeClient';

export type MatrixelAppDockModus = 'spalte' | 'schublade' | 'leiste' | 'voll';

export type MatrixelAppRecht = 'data' | 'files' | 'ai' | 'audio';

export interface MatrixelMiniSdk {
  /** Eindeutige ID der aufrufenden App */
  readonly appId: string;

  /** Kontakt 1: Dock- & Bühnen-Steuerung (Spalte, Schublade, Leiste, Schließen) */
  readonly dock: {
    schliessen: () => void;
    meldeTitel: (titel: string) => void;
    oeffneChat: () => void;
  };

  /** Kontakt 2: Design-Tokens & Mitteilungen im aktiven Matrixel-Design */
  readonly ui: {
    benachrichtige: (nachricht: string, typ?: 'info' | 'erfolg' | 'warnung') => void;
    gibCssToken: (tokenName: string, fallback?: string) => string;
  };

  /** Kontakt 3: Multi-User-SSD-Datenspeicher (automatisch pro Benutzer isoliert + Wohnzimmer-Raum & 7-Tage-Auto-Backup) */
  readonly data: {
    lade: <T>(schluessel: string, standardWert: T) => T;
    speichere: <T>(schluessel: string, wert: T) => void;
    entferne: (schluessel: string) => void;
    ladeGemeinsam: <T>(schluessel: string, standardWert: T) => T;
    speichereGemeinsam: <T>(schluessel: string, wert: T) => void;
    abonniere: (schluessel: string, cb: () => void, gemeinsam?: boolean) => () => void;
  };

  /** Kontakt 4: KI-Brücke (Nachricht/Prompt in den aktiven Chat oder Vorlesen) */
  readonly ai: {
    sendeAnChat: (text: string) => void;
    liesVor: (text: string) => void;
    gibZugewiesenesModell: () => string;
  };

  /** Kontakt 5: Dateizugriff über den Matrixel-Dateimanager (mit serverseitigem 🔒 KI-Schloss) */
  readonly files: {
    listeOrdner: (relPfad?: string) => ReturnType<typeof defaultFileManagerClient.list>;
    ladeVorschau: (relPfad: string) => ReturnType<typeof defaultFileManagerClient.fetchHumanPreview>;
    schreibeTextDatei: (relPfad: string, inhalt: string) => ReturnType<typeof defaultFileManagerClient.writeTextFile>;
    inPapierkorb: (relPfad: string, aktuellerOrdner: string) => ReturnType<typeof defaultFileManagerClient.moveToTrash>;
    sendeDateiAnChat: (relPfad: string) => ReturnType<typeof defaultFileManagerClient.sendFileToChat>;
  };

  /** Kontakt 6: Zentraler 30-Tage-OS-Papierkorb für eigene App-Einträge (Rezepte, Einträge, Karten) */
  readonly trash: {
    legeInPapierkorb: (eintragId: string, titel: string, daten: unknown) => Promise<void>;
  };

  /** Kontakt 7: Zweisprachige OS-Übersetzung (DE/EN) für Steckdosen-Apps */
  readonly i18n: {
    readonly sprache: string;
    readonly istEnglisch: boolean;
    t: (key: string, vars?: Record<string, string | number>) => string;
  };

  /** Kontakt 8: Kopflose Linux-OS-Dienste (Taskmanager, GPU, Galerie, Laufwerke & Treiber) */
  readonly os: typeof defaultOsLinuxWerkzeugeClient;
}

export interface ErstelleMiniSdkOptionen {
  appId: string;
  onClose?: () => void;
  onOpenChat?: () => void;
  onTitleChange?: (titel: string) => void;
}

/**
 * Erzeugt eine isolierte Gold-Steckdosen-Instanz (Mini-SDK v2) für eine Steckdosen-App.
 * Verbindet jede App automatisch mit dem Linux-SSD-Speicher (.os-state), Multi-User-Trennung,
 * Design-Tokens, KI-Schloss und dem 30-Tage-OS-Papierkorb.
 */
export function erstelleMatrixelMiniSdk(optionen: ErstelleMiniSdkOptionen): MatrixelMiniSdk {
  const { appId, onClose, onOpenChat, onTitleChange } = optionen;
  const legacyPraefix = `matrixel.appdata.${appId}.`;
  const ssdPraefix = `app.${appId}.`;

  const baueSsdKey = (schluessel: string) =>
    `${ssdPraefix}${String(schluessel || 'state').replace(/[^a-zA-Z0-9_.-]/g, '_')}`;

  return {
    appId,
    dock: {
      schliessen: () => {
        if (onClose) onClose();
      },
      meldeTitel: (titel: string) => {
        if (onTitleChange) onTitleChange(titel);
      },
      oeffneChat: () => {
        if (onOpenChat) {
          onOpenChat();
        } else if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('matrixel:show-chat-sheet'));
        }
      },
    },
    ui: {
      benachrichtige: (nachricht: string, typ: 'info' | 'erfolg' | 'warnung' = 'info') => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('matrixel:app-toast', { detail: { appId, nachricht, typ } })
          );
        }
      },
      gibCssToken: (tokenName: string, fallback = ''): string => {
        if (typeof window === 'undefined') return fallback;
        const val = getComputedStyle(document.documentElement).getPropertyValue(tokenName).trim();
        return val || fallback;
      },
    },
    data: {
      lade: <T,>(schluessel: string, standardWert: T): T => {
        const ssdKey = baueSsdKey(schluessel);
        void defaultOsZustandsClient.hydriereSchluessel('user', ssdKey);
        const paket = defaultOsZustandsClient.leseSynchron<T>('user', ssdKey);
        if (paket && paket.data !== undefined && paket.data !== null) {
          return paket.data;
        }
        // Nahtlose Einmal-Migration aus altem localStorage (Mini-SDK v1)
        try {
          const roh = localStorage.getItem(`${legacyPraefix}${schluessel}`);
          if (roh !== null) {
            const migriert = JSON.parse(roh) as T;
            defaultOsZustandsClient.schreibe('user', ssdKey, migriert);
            localStorage.removeItem(`${legacyPraefix}${schluessel}`);
            return migriert;
          }
        } catch {
          // Ignoriere
        }
        return standardWert;
      },
      speichere: <T,>(schluessel: string, wert: T): void => {
        defaultOsZustandsClient.schreibe('user', baueSsdKey(schluessel), wert);
      },
      entferne: (schluessel: string): void => {
        defaultOsZustandsClient.schreibe('user', baueSsdKey(schluessel), null);
        try {
          localStorage.removeItem(`${legacyPraefix}${schluessel}`);
        } catch {
          // Ignoriere
        }
      },
      ladeGemeinsam: <T,>(schluessel: string, standardWert: T): T => {
        const ssdKey = baueSsdKey(schluessel);
        void defaultOsZustandsClient.hydriereSchluessel('shared', ssdKey);
        const paket = defaultOsZustandsClient.leseSynchron<T>('shared', ssdKey);
        return paket && paket.data !== undefined && paket.data !== null
          ? paket.data
          : standardWert;
      },
      speichereGemeinsam: <T,>(schluessel: string, wert: T): void => {
        defaultOsZustandsClient.schreibe('shared', baueSsdKey(schluessel), wert);
      },
      abonniere: (schluessel: string, cb: () => void, gemeinsam = false): (() => void) => {
        return defaultOsZustandsClient.abonniereSchluessel(
          gemeinsam ? 'shared' : 'user',
          baueSsdKey(schluessel),
          cb
        );
      },
    },
    ai: {
      gibZugewiesenesModell: () => defaultKiOrchesterRegistry.gibEffektivesModell('app:' + appId),
      sendeAnChat: (text: string) => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('matrixel:app-send-to-chat', { detail: { appId, text } })
          );
        }
      },
      liesVor: (text: string) => {
        let browserHatStimme = false;
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            const voices = window.speechSynthesis.getVoices();
            browserHatStimme = voices.length > 0;
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(text);
            utter.lang = 'de-DE';
            window.speechSynthesis.speak(utter);
          } catch {
            // ignorieren
          }
        }
        if (!browserHatStimme && typeof window !== 'undefined') {
          void fetch('/api/os/hardware/audio', {
            method: 'POST',
            headers: defaultOsBenutzerDomain.gibAuthHeaders(true),
            body: JSON.stringify({ testSpeak: text }),
          }).catch(() => {});
        }
      },
    },
    files: {
      listeOrdner: (relPfad = '') => defaultFileManagerClient.list(relPfad),
      ladeVorschau: (relPfad: string) => defaultFileManagerClient.fetchHumanPreview(relPfad),
      schreibeTextDatei: (relPfad: string, inhalt: string) =>
        defaultFileManagerClient.writeTextFile(relPfad, inhalt),
      inPapierkorb: (relPfad: string, aktuellerOrdner: string) =>
        defaultFileManagerClient.moveToTrash(relPfad, aktuellerOrdner),
      sendeDateiAnChat: (relPfad: string) => defaultFileManagerClient.sendFileToChat(relPfad),
    },
    trash: {
      legeInPapierkorb: async (eintragId: string, titel: string, daten: unknown) => {
        try {
          const resp = await fetch('/api/os/trash/put-object', {
            method: 'POST',
            headers: {
              ...defaultOsBenutzerDomain.gibAuthHeaders(true),
              'X-Requested-With': 'Matrixel',
            },
            body: JSON.stringify({
              kind: 'app',
              objectId: `${appId}-${eintragId}`,
              title: `🧩 [${appId}] ${titel}`,
              payload: { appId, eintragId, daten },
            }),
          });
          if (resp.ok && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
          }
        } catch {
          // Offline-Fallback
        }
      },
    },
    i18n: {
      get sprache() {
        return typeof document !== 'undefined' ? document.documentElement.lang || 'de' : 'de';
      },
      get istEnglisch() {
        const l = typeof document !== 'undefined' ? document.documentElement.lang || '' : '';
        return l.toLowerCase().startsWith('en');
      },
      t: (key: string, vars?: Record<string, string | number>) => translateGlobal(key, vars),
    },
    os: defaultOsLinuxWerkzeugeClient,
  };
}
