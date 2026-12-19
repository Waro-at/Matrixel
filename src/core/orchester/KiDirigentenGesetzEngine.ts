import type { AppSettings, EngineProfile } from '../../types/chat';
import { defaultKiOrchesterRegistry } from './KiOrchesterRegistry';
import { defaultOsKiOrchesterClient } from './OsKiOrchesterClient';

export type OrchesterMusikerRolle =
  | 'hausgeist'
  | 'gedaechtnis'
  | 'baumeister'
  | 'zoellner'
  | 'bibliothekar';

const ROLLEN_ZU_PULT: Record<OrchesterMusikerRolle, { pultId: string; icon: string; nameDe: string }> = {
  hausgeist: { pultId: 'hb.hausgeist', icon: '⚡', nameDe: 'Hausgeist (Schnell-Helfer)' },
  gedaechtnis: { pultId: 'hb.gedaechtnis', icon: '🧠', nameDe: 'Gedächtnis-Pfleger' },
  baumeister: { pultId: 'hb.baumeister', icon: '🛠️', nameDe: 'Baumeister & Code-Lotse' },
  zoellner: { pultId: 'hb.zoellner', icon: '🛡️', nameDe: 'Datenschutz-Zöllner' },
  bibliothekar: { pultId: 'hb.bibliothekar', icon: '📚', nameDe: 'Haus-Bibliothekar' },
};

/**
 * 🎻 Dirigenten-Gesetz-Engine:
 * Hält die Orchester-Registry ab App-Start synchron und baut für Cloud-Dirigenten
 * das Live-Notenpult der verfügbaren lokalen 0-€-Musiker auf.
 */
export class KiDirigentenGesetzEngine {
  private letzterInventarAbrufMs = 0;

  public synchronisiereAbAppStart(settings: AppSettings, profiles: EngineProfile[]): void {
    defaultKiOrchesterRegistry.verbindeLiveSettings({
      settings,
      profiles,
      visionTarget: { provider: '', model: '' },
      onUpdateSettings: () => {},
      onUpdateVisionTarget: () => {},
    });

    const jetzt = Date.now();
    if (jetzt - this.letzterInventarAbrufMs > 45_000) {
      this.letzterInventarAbrufMs = jetzt;
      const ollamaProf = profiles.find((p) => p.provider === 'ollama');
      void defaultOsKiOrchesterClient.aktualisiereHardwareUndInventar(ollamaProf?.baseUrl);
    }
  }

  public ermittleLokalesModellFuerRolle(rolle: OrchesterMusikerRolle): string {
    const info = ROLLEN_ZU_PULT[rolle] || ROLLEN_ZU_PULT.hausgeist;
    const gewaehlt = defaultKiOrchesterRegistry.gibEffektivesModell(info.pultId);
    if (gewaehlt && (gewaehlt.startsWith('ollama::') || gewaehlt.startsWith('lmstudio::'))) {
      return gewaehlt.replace(/^(ollama|lmstudio)::/i, '');
    }
    const hw = defaultOsKiOrchesterClient.gibHardwareKontext();
    const pool = hw.ollamaModelle.filter((m) => !/embed|bge|nomic-embed/i.test(m.name));
    const warm = pool.find((m) => m.vramLoadedBytes > 0);
    return warm?.name || pool[0]?.name || '';
  }

  public baueDirigentenPromptBlock(istCloudDirigent: boolean): string {
    if (!istCloudDirigent) return '';
    const hw = defaultOsKiOrchesterClient.gibHardwareKontext();
    if (!hw.ollamaErreichbar || hw.ollamaModelle.length === 0) return '';

    const zeilen: string[] = [];
    for (const [rolle, meta] of Object.entries(ROLLEN_ZU_PULT) as Array<
      [OrchesterMusikerRolle, { pultId: string; icon: string; nameDe: string }]
    >) {
      const mod = this.ermittleLokalesModellFuerRolle(rolle);
      if (mod) {
        zeilen.push('• role="' + rolle + '" -> ' + meta.icon + ' ' + meta.nameDe + ' (Lokal 0€: ' + mod + ')');
      }
    }
    if (zeilen.length === 0) return '';

    return [
      '[🎻 MATRIXEL KI-ORCHESTER & DIRIGENTEN-GESETZ (AKTIV)]',
      'Du führst als Dirigent das Gespräch. Auf dieser Linux-Maschine stehen dir echte lokale 0-€-Musiker zur Seite:',
      ...zeilen,
      'Dirigenten-Regel: Für isolierte Fleiß-, Vorfilter-, Zusammenfassungs-, Formatierungs- oder Datenschutz-Teilaufgaben kannst du das Tool "delegate_to_musician" mit einem präzisen Mini-Notenblatt (scoreSheet) aufrufen.',
    ].join('\n');
  }
}

export const defaultKiDirigentenGesetz = new KiDirigentenGesetzEngine();
