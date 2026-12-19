import { dispatchOpenOsBibliothekar } from '../../../apps/bibliothekar/BibliothekarDockApp';
import { dispatchToggleTigerenten } from '../../../components/os/OsTigerentenOverlay';
import { synchronisiereAlleLaufzeitAppsInsOs } from '../../apps/LaufzeitDockBridge';
import { dispatchToggleGlasSnake } from '../../../components/os/OsGlasSnakeOverlay';
import { dispatchOpenOsDateimanager, dispatchOpenOsKalender, dispatchOpenOsPapierkorb } from '../../../modules/osDock/osDockWorkspaceBridge';
import { translateGlobal } from '../../../i18n/LanguageContext';
import { LANGUAGE_STORAGE_KEY } from '../../../i18n/translations';
import { defaultFileManagerClient } from '../../../modules/fileManager/fileManagerClient';
import { defaultAppRegistry } from '../../apps/AppRegistry';
import { defaultOsHardwareClient } from '../OsHardwareClient';
import type { IOsBefehl } from './OsBefehlsTypen';
import { defaultOsCommandBus } from './OsCommandBus';

let kernInitialisiert = false;

function oeffneBuehne(stage: 'desktop' | 'easel' | 'whiteboard' | 'notes-todo', labelKey: string) {
  window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage, forceOpen: true } }));
  return {
    ok: true,
    nachricht: translateGlobal('os.cmd.done.opened', { target: translateGlobal(labelKey) }),
  };
}

function oeffneHeimatUnterordner(dir: string, labelKey: string) {
  dispatchOpenOsDateimanager(dir, Boolean(dir));
  return {
    ok: true,
    nachricht: translateGlobal('os.cmd.done.opened', { target: translateGlobal(labelKey) }),
  };
}

/**
 * Registriert einmalig alle Kern-Befehle von Matrixel-OS sowie reaktiv alle Steckdosen-Apps.
 */
export function initialisiereOsKernBefehle(): void {
  if (kernInitialisiert || typeof window === 'undefined') return;
  kernInitialisiert = true;

  const kernBefehle: IOsBefehl[] = [
    {
      id: 'stage.desktop',
      kategorie: 'navigation',
      icon: '🖥️',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.stage.desktop',
      sprachMusterDe: ['schreibtisch', 'desktop oeffnen', 'startbildschirm', 'hauptbuehne'],
      sprachMusterEn: ['open desktop', 'show desktop', 'home screen'],
      fuehreAus: () => oeffneBuehne('desktop', 'os.cmd.stage.desktop'),
    },
    {
      id: 'stage.easel',
      kategorie: 'navigation',
      icon: '🎨',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.stage.easel',
      sprachMusterDe: ['bild atelier', 'atelier oeffnen', 'staffelei', 'leuchttisch'],
      sprachMusterEn: ['open studio', 'image studio', 'open easel'],
      fuehreAus: () => oeffneBuehne('easel', 'os.cmd.stage.easel'),
    },
    {
      id: 'stage.whiteboard',
      kategorie: 'navigation',
      icon: '✒️',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.stage.whiteboard',
      sprachMusterDe: ['skizzenbrett', 'skizzenatelier', 'skizze oeffnen', 'zeichnen'],
      sprachMusterEn: ['open whiteboard', 'sketch studio', 'open sketch'],
      fuehreAus: () => oeffneBuehne('whiteboard', 'os.cmd.stage.whiteboard'),
    },
    {
      id: 'apps.bibliothekar',
      kategorie: 'apps',
      icon: '📚',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.apps.bibliothekar',
      sprachMusterDe: [
        'bibliothekar',
        'haus bibliothekar',
        'bibliothek oeffnen',
        'wissen durchsuchen',
      ],
      sprachMusterEn: [
        'open librarian',
        'house librarian',
        'open library',
        'search knowledge',
      ],
      fuehreAus: () => {
        dispatchOpenOsBibliothekar();
        return { ok: true, nachricht: translateGlobal('os.cmd.apps.bibliothekar') };
      },
    },
    {
      id: 'stage.notes',
      kategorie: 'navigation',
      icon: '☑️',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.stage.notes',
      sprachMusterDe: ['notizen', 'todo liste', 'aufgaben oeffnen', 'pinwand'],
      sprachMusterEn: ['open notes', 'todo board', 'open tasks'],
      fuehreAus: () => oeffneBuehne('notes-todo', 'os.cmd.stage.notes'),
    },
    {
      id: 'files.home',
      kategorie: 'dateien',
      icon: '🏠',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.files.home',
      sprachMusterDe: ['heimatordner', 'dateimanager', 'dateien oeffnen'],
      sprachMusterEn: ['home folder', 'file manager', 'open files'],
      fuehreAus: () => oeffneHeimatUnterordner('', 'os.cmd.files.home'),
    },
    {
      id: 'files.documents',
      kategorie: 'dateien',
      icon: '📂',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.files.documents',
      sprachMusterDe: ['dokumente oeffnen', 'ordner dokumente'],
      sprachMusterEn: ['open documents', 'documents folder'],
      fuehreAus: () => oeffneHeimatUnterordner('Dokumente', 'os.cmd.files.documents'),
    },
    {
      id: 'files.shared',
      kategorie: 'dateien',
      icon: '🏠',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.files.shared',
      sprachMusterDe: ['gemeinsam oeffnen', 'ordner gemeinsam', 'wohnzimmer ordner'],
      sprachMusterEn: ['open shared', 'shared folder'],
      fuehreAus: () => oeffneHeimatUnterordner('Gemeinsam', 'os.cmd.files.shared'),
    },
    {
      id: 'files.usb',
      kategorie: 'dateien',
      icon: '🔌',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.files.usb',
      sprachMusterDe: ['wechselmedien', 'usb stick oeffnen', 'usb ordner'],
      sprachMusterEn: ['removable media', 'open usb'],
      fuehreAus: () => oeffneHeimatUnterordner('Wechselmedien', 'os.cmd.files.usb'),
    },
    {
      id: 'fun.glassSnake',
      kategorie: 'apps',
      icon: '🐍',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.fun.glassSnake',
      sprachMusterDe: ['snake starten', 'glas snake', 'schlangenspiel', 'snake beenden', 'spiel starten'],
      sprachMusterEn: ['start snake', 'glass snake', 'snake game', 'stop snake'],
      fuehreAus: () => {
        dispatchToggleGlasSnake();
        return { ok: true, nachricht: translateGlobal('os.cmd.fun.glassSnake') };
      },
    },
    {
      id: 'app.filemanager',
      kategorie: 'dateien',
      icon: '📁',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.app.filemanager',
      statischerTitel: 'Dateimanager öffnen',
      sprachMusterDe: ['dateimanager oeffnen', 'dateien oeffnen', 'ordner oeffnen', 'heimatordner oeffnen'],
      sprachMusterEn: ['open file manager', 'open files', 'open folders'],
      fuehreAus: () => {
        dispatchOpenOsDateimanager('', false);
        return { ok: true, nachricht: '📁 Dateimanager geöffnet' };
      },
    },
    {
      id: 'app.calendar',
      kategorie: 'dateien',
      icon: '📅',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.app.calendar',
      sprachMusterDe: ['kalender oeffnen', 'kalender zeigen', 'termine zeigen', 'monatsansicht'],
      sprachMusterEn: ['open calendar', 'show calendar', 'show schedule'],
      fuehreAus: () => { dispatchOpenOsKalender(); return { ok: true, nachricht: translateGlobal('os.cmd.app.calendar') }; },
    },
    {
      id: 'files.trash',
      kategorie: 'dateien',
      icon: '🗑️',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.files.trash',
      sprachMusterDe: ['papierkorb anzeigen', 'papierkorb oeffnen', 'muelleimer zeigen'],
      sprachMusterEn: ['show trash', 'open trash', 'recycle bin'],
      fuehreAus: () => { dispatchOpenOsPapierkorb(); return { ok: true, nachricht: translateGlobal('os.cmd.files.trash') }; },
    },
    {
      id: 'audio.volume',
      kategorie: 'audio',
      icon: '🔊',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.audio.volume',
      sprachMusterDe: ['lautstaerke', 'ton setzen'],
      sprachMusterEn: ['set volume', 'volume percent'],
      fuehreAus: async (params) => {
        const ziel =
          typeof params.zahlenWert === 'number'
            ? params.zahlenWert
            : defaultOsHardwareClient.gibZustand().audio.lautstaerkeProzent;
        await defaultOsHardwareClient.setzeAudio({ volume: ziel });
        return { ok: true, nachricht: translateGlobal('os.cmd.done.volumeSet', { vol: ziel }) };
      },
    },
    {
      id: 'audio.louder',
      kategorie: 'audio',
      icon: '🔊',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.audio.louder',
      sprachMusterDe: ['lauter', 'ton lauter', 'lautstaerke erhoehen'],
      sprachMusterEn: ['louder', 'volume up', 'increase volume'],
      fuehreAus: async () => {
        const akt = defaultOsHardwareClient.gibZustand().audio.lautstaerkeProzent;
        const ziel = Math.min(100, akt + 10);
        await defaultOsHardwareClient.setzeAudio({ volume: ziel });
        return { ok: true, nachricht: translateGlobal('os.cmd.done.volumeSet', { vol: ziel }) };
      },
    },
    {
      id: 'audio.quieter',
      kategorie: 'audio',
      icon: '🔉',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.audio.quieter',
      sprachMusterDe: ['leiser', 'ton leiser', 'lautstaerke senken'],
      sprachMusterEn: ['quieter', 'volume down', 'decrease volume'],
      fuehreAus: async () => {
        const akt = defaultOsHardwareClient.gibZustand().audio.lautstaerkeProzent;
        const ziel = Math.max(0, akt - 10);
        await defaultOsHardwareClient.setzeAudio({ volume: ziel });
        return { ok: true, nachricht: translateGlobal('os.cmd.done.volumeSet', { vol: ziel }) };
      },
    },
    {
      id: 'audio.mute',
      kategorie: 'audio',
      icon: '🔇',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.audio.mute',
      sprachMusterDe: ['ton stumm', 'stummschalten', 'ton aus', 'ton ein'],
      sprachMusterEn: ['mute audio', 'unmute audio', 'toggle mute'],
      fuehreAus: async () => {
        await defaultOsHardwareClient.setzeAudio({ mute: 'toggle' });
        return { ok: true, nachricht: translateGlobal('os.cmd.done.audioToggled') };
      },
    },
    {
      id: 'audio.micMute',
      kategorie: 'audio',
      icon: '🎙️',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.audio.micMute',
      sprachMusterDe: ['mikrofon stumm', 'mikro aus', 'mikrofon umschalten'],
      sprachMusterEn: ['mute microphone', 'toggle mic', 'unmute mic'],
      fuehreAus: async () => {
        await defaultOsHardwareClient.setzeAudio({ micMute: 'toggle' });
        return { ok: true, nachricht: translateGlobal('os.cmd.done.micToggled') };
      },
    },
    {
      id: 'system.langToggle',
      kategorie: 'system',
      icon: '🌐',
      sicherheit: 'gruen',
      titelKey: 'os.cmd.system.langToggle',
      sprachMusterDe: ['sprache wechseln', 'auf englisch', 'auf deutsch'],
      sprachMusterEn: ['switch language', 'english', 'german'],
      fuehreAus: () => {
        const aktuell = document.documentElement.lang === 'en' ? 'en' : 'de';
        const ziel = aktuell === 'de' ? 'en' : 'de';
        try {
          window.localStorage.setItem(LANGUAGE_STORAGE_KEY, ziel);
          window.dispatchEvent(
            new StorageEvent('storage', { key: LANGUAGE_STORAGE_KEY, newValue: ziel })
          );
        } catch {}
        return {
          ok: true,
          nachricht: translateGlobal('os.cmd.done.langSwitched', {
            lang: ziel === 'en' ? 'English' : 'Deutsch',
          }),
        };
      },
    },
    {
      id: 'system.maintenance',
      kategorie: 'system',
      icon: '✨',
      sicherheit: 'gelb',
      titelKey: 'os.cmd.system.maintenance',
      sprachMusterDe: ['wartung starten', 'ssd bereinigen', 'cache leeren'],
      sprachMusterEn: ['run maintenance', 'clean cache', 'ssd cleanup'],
      fuehreAus: async () => {
        const msg = await defaultOsHardwareClient.starteSofortWartung();
        return { ok: true, nachricht: msg };
      },
    },
    {
      id: 'system.lock',
      kategorie: 'system',
      icon: '🔒',
      sicherheit: 'gelb',
      titelKey: 'os.cmd.system.lock',
      sprachMusterDe: ['bildschirm sperren', 'sperren', 'benutzer wechseln'],
      sprachMusterEn: ['lock screen', 'switch user'],
      fuehreAus: () => {
        defaultOsHardwareClient.sperreBildschirm();
        return { ok: true, nachricht: translateGlobal('os.cmd.done.locked') };
      },
    },
    {
      id: 'trash.empty',
      kategorie: 'system',
      icon: '🗑️',
      sicherheit: 'rot',
      titelKey: 'os.cmd.trash.empty',
      sprachMusterDe: ['papierkorb leeren', 'papierkorb endgueltig leeren'],
      sprachMusterEn: ['empty trash', 'clear recycle bin'],
      fuehreAus: async () => {
        await defaultFileManagerClient.emptyTrash();
        return { ok: true, nachricht: translateGlobal('os.cmd.done.trashEmptied') };
      },
    },
  ];

  for (const b of kernBefehle) {
    defaultOsCommandBus.registriere(b);
  }

  // Dynamische Auto-Registrierung aller Steckdosen-Apps (Kern + User-Space ~/Matrixel/apps/)
  const synchronisiereSteckdosenApps = () => {
    for (const eintrag of defaultAppRegistry.gibAlle()) {
      const m = eintrag.manifest;
      const cmdId = `app.open.${m.id}`;
      defaultOsCommandBus.registriere({
        id: cmdId,
        kategorie: 'apps',
        icon: m.icon || '🧩',
        sicherheit: 'gruen',
        titelKey: cmdId,
        statischerTitel: `${m.titel}`,
        sprachMusterDe: [`oeffne ${m.titel}`, `starte ${m.titel}`, m.titel],
        sprachMusterEn: [`open ${m.titel}`, `launch ${m.titel}`, m.titel],
        fuehreAus: () => {
          window.dispatchEvent(
            new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop' } })
          );
          window.dispatchEvent(
            new CustomEvent('matrixel:open-steckdosen-app', { detail: { appId: m.id } })
          );
          return {
            ok: true,
            nachricht: translateGlobal('os.cmd.done.opened', { target: m.titel }),
          };
        },
      });
    }
  };

  synchronisiereSteckdosenApps();
  defaultOsCommandBus.registriere({
    id: 'os.accessibility.tigerenten',
    kategorie: 'system',
    icon: '🐯',
    sicherheit: 'gruen',
    titelKey: 'os.tigerenten.cmdTitle',
    sprachMusterDe: ['tigerenten', 'tigerenten modus', 'einrast maus', 'verweil klick', 'kinder hilfe'],
    sprachMusterEn: ['tigerenten', 'dwell click', 'snap mouse', 'accessibility mode'],
    fuehreAus: () => {
      dispatchToggleTigerenten();
      return { ok: true, nachricht: '🐯 Tigerenten-Hilfe umgeschaltet.' };
    },
  });
  defaultAppRegistry.subscribe(synchronisiereSteckdosenApps);
  void synchronisiereAlleLaufzeitAppsInsOs();
}
