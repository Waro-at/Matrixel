import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { osBenutzerEngine } from '../OsBenutzerEngine.ts';
import { osPfadArchitektur } from '../OsPfadArchitektur.ts';
import { osSprachDienst, type OsSprachCode } from '../OsSprachDienst.ts';

const execFileAsync = promisify(execFile);

export interface LinuxLaufwerkEintrag {
  geraetPfad: string;
  name: string;
  label: string;
  dateisystem: string;
  gesamtGb: number;
  freiGb: number;
  belegtProzent: number;
  mountpunkt: string;
  eingehaengt: boolean;
  istWechselmedium: boolean;
  modell?: string;
}

interface LsblkKnoten {
  name?: string;
  path?: string;
  label?: string | null;
  fstype?: string | null;
  size?: number | string | null;
  fsavail?: number | string | null;
  'fsuse%'?: string | null;
  mountpoint?: string | null;
  rm?: boolean | number | null;
  tran?: string | null;
  model?: string | null;
  children?: LsblkKnoten[];
}

/**
 * Ueberwacht interne SSDs/NVMe-Laufwerke sowie angesteckte USB-/SD-Medien (auch ungemountet im Kiosk-OS!),
 * erlaubt passwortfreies Einhängen/Auswerfen via udisksctl und spiegelt Wechselmedien in ~/Matrixel-Heimat/users/<id>/Wechselmedien/.
 */
export class LinuxStorageMonitor {
  public async leseLaufwerke(sprache: OsSprachCode = 'de'): Promise<LinuxLaufwerkEintrag[]> {
    try {
      const { stdout } = await execFileAsync(
        'lsblk',
        ['-J', '-b', '-o', 'NAME,PATH,LABEL,FSTYPE,SIZE,FSAVAIL,FSUSE%,MOUNTPOINT,RM,TRAN,MODEL'],
        { timeout: 2500 }
      );
      const parsed = JSON.parse(stdout) as { blockdevices?: LsblkKnoten[] };
      const ergebnis: LinuxLaufwerkEintrag[] = [];

      const istSystemMount = (m: string): boolean =>
        m === '/' ||
        m === '/home' ||
        m === '/boot' ||
        m.startsWith('/boot/') ||
        m === '/var' ||
        m === '/usr';

      const hatSystemPartition = (k: LsblkKnoten): boolean => {
        const m = String(k.mountpoint || '').trim();
        if (m && istSystemMount(m)) return true;
        return Array.isArray(k.children) ? k.children.some(hatSystemPartition) : false;
      };

      const durchlaufe = (
        knoten: LsblkKnoten,
        elternModell?: string,
        elternUsb?: boolean,
        istSystemPlatte = false
      ) => {
        const modell = (knoten.model || elternModell || '').trim() || undefined;
        const istUsb =
          Boolean(elternUsb) ||
          Boolean(knoten.rm) ||
          String(knoten.tran || '').toLowerCase() === 'usb';

        const mp = String(knoten.mountpoint || '').trim();
        const fstype = String(knoten.fstype || '').trim();
        const hatKinder = Array.isArray(knoten.children) && knoten.children.length > 0;
        const sizeBytes = Number(knoten.size) || 0;
        const availBytes = Number(knoten.fsavail) || 0;
        const usePct = Number(String(knoten['fsuse%'] || '0').replace('%', '')) || 0;

        if (mp && !mp.startsWith('/snap') && mp !== '[SWAP]' && !mp.startsWith('/boot')) {
          const istWechsel = istUsb || mp.startsWith('/media/') || mp.startsWith('/run/media/');
          ergebnis.push({
            geraetPfad: String(knoten.path || `/dev/${knoten.name || ''}`),
            name: String(knoten.name || ''),
            label:
              String(knoten.label || '').trim() ||
              (mp === '/' ? osSprachDienst.t(sprache, 'os.storage.defaultSystemSsd') : mp.split('/').pop() || String(knoten.name || '')),
            dateisystem: fstype || 'linux',
            gesamtGb: Math.round((sizeBytes / 1024 / 1024 / 1024) * 10) / 10,
            freiGb: Math.round((availBytes / 1024 / 1024 / 1024) * 10) / 10,
            belegtProzent: usePct,
            mountpunkt: mp,
            eingehaengt: true,
            istWechselmedium: !istSystemPlatte && istWechsel && !istSystemMount(mp),
            modell,
          });
        } else if (!istSystemPlatte && !mp && istUsb && fstype && fstype !== 'swap' && !hatKinder && sizeBytes > 0) {
          // Ungemounteter USB-Stick / SD-Karte (wichtig fuer reines Kiosk-Linux ohne Desktop-Automounter!)
          ergebnis.push({
            geraetPfad: String(knoten.path || `/dev/${knoten.name || ''}`),
            name: String(knoten.name || ''),
            label: String(knoten.label || '').trim() || osSprachDienst.t(sprache, 'os.storage.defaultUsbLabel', { name: knoten.name || 'USB' }),
            dateisystem: fstype,
            gesamtGb: Math.round((sizeBytes / 1024 / 1024 / 1024) * 10) / 10,
            freiGb: 0,
            belegtProzent: 0,
            mountpunkt: '',
            eingehaengt: false,
            istWechselmedium: true,
            modell,
          });
        }

        if (Array.isArray(knoten.children)) {
          for (const kind of knoten.children) {
            durchlaufe(kind, modell, istUsb, istSystemPlatte);
          }
        }
      };

      for (const dev of Array.isArray(parsed.blockdevices) ? parsed.blockdevices : []) {
        durchlaufe(dev, undefined, false, hatSystemPartition(dev));
      }
      return ergebnis;
    } catch {
      return [];
    }
  }

  private aktualisiereHeimatSymlinks(label: string, mountpunkt: string | null, userId?: string): void {
    const sauberLabel = String(label || 'USB')
      .replace(/[^a-zA-Z0-9äöüÄÖÜß._-]/g, '_')
      .slice(0, 48) || 'USB';
    const uebersicht = osBenutzerEngine.holeUebersicht();
    const zielIds = userId ? [userId] : uebersicht.benutzer.map((b) => b.id);

    for (const uid of zielIds) {
      const home = osBenutzerEngine.sichereLinuxOrdnerFuerBenutzer(uid);
      const medienDir = path.join(home, 'Wechselmedien');
      osPfadArchitektur.sichereOrdner(medienDir, 0o700);
      const linkPfad = path.join(medienDir, sauberLabel);
      try {
        if (fs.lstatSync(linkPfad).isSymbolicLink()) {
          fs.unlinkSync(linkPfad);
        }
      } catch {
        // Existiert noch nicht
      }
      if (mountpunkt && fs.existsSync(mountpunkt)) {
        try {
          fs.symlinkSync(mountpunkt, linkPfad, 'dir');
        } catch {
          // Ignoriere Dateisysteme ohne Symlink
        }
      }
    }
  }

  public async haengeWechselmediumEin(
    geraetPfad: string,
    userId?: string,
    sprache: OsSprachCode = 'de'
  ): Promise<{ ok: boolean; code: string; nachricht: string; mountpunkt?: string }> {
    const sauber = String(geraetPfad || '').trim();
    if (!/^\/dev\/[a-zA-Z0-9_-]+$/.test(sauber)) {
      return { ok: false, code: 'os.err.invalidDevicePath', nachricht: osSprachDienst.t(sprache, 'os.err.invalidDevicePath') };
    }
    const laufwerkeVorher = await this.leseLaufwerke(sprache);
    const treffer = laufwerkeVorher.find((l) => l.geraetPfad === sauber);
    if (!treffer || !treffer.istWechselmedium) {
      return { ok: false, code: 'os.err.removableOnly', nachricht: osSprachDienst.t(sprache, 'os.err.removableOnly') };
    }
    if (treffer.eingehaengt && treffer.mountpunkt) {
      this.aktualisiereHeimatSymlinks(treffer.label, treffer.mountpunkt, userId);
      return { ok: true, code: 'os.storage.alreadyMounted', nachricht: osSprachDienst.t(sprache, 'os.storage.alreadyMounted', { label: treffer.label }), mountpunkt: treffer.mountpunkt };
    }

    try {
      if (!fs.existsSync('/usr/bin/udisksctl')) {
        return { ok: false, code: 'os.err.udisksMissing', nachricht: osSprachDienst.t(sprache, 'os.err.udisksMissing') };
      }
      await execFileAsync('udisksctl', ['mount', '-b', sauber, '--no-user-interaction'], { timeout: 8000 });
      const laufwerkeNachher = await this.leseLaufwerke(sprache);
      const neu = laufwerkeNachher.find((l) => l.geraetPfad === sauber);
      const mp = neu?.mountpunkt || '';
      if (mp) {
        this.aktualisiereHeimatSymlinks(neu?.label || treffer.label, mp, userId);
      }
      return {
        ok: true,
        code: 'os.storage.mountSuccess',
        nachricht: osSprachDienst.t(sprache, 'os.storage.mountSuccess', { label: treffer.label }),
        mountpunkt: mp,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        code: 'os.storage.mountFailed',
        nachricht: osSprachDienst.t(sprache, 'os.storage.mountFailed', { reason: err instanceof Error ? err.message : 'udisksctl' }),
      };
    }
  }

  public async wirfWechselmediumAus(
    geraetPfad: string,
    sprache: OsSprachCode = 'de'
  ): Promise<{ ok: boolean; code: string; nachricht: string }> {
    const sauber = String(geraetPfad || '').trim();
    if (!/^\/dev\/[a-zA-Z0-9_-]+$/.test(sauber)) {
      return { ok: false, code: 'os.err.invalidDevicePath', nachricht: osSprachDienst.t(sprache, 'os.err.invalidDevicePath') };
    }

    const laufwerke = await this.leseLaufwerke(sprache);
    const treffer = laufwerke.find((l) => l.geraetPfad === sauber);
    if (!treffer || !treffer.istWechselmedium) {
      return {
        ok: false,
        code: 'os.err.removableOnly',
        nachricht: osSprachDienst.t(sprache, 'os.err.removableOnly'),
      };
    }

    try {
      if (treffer.eingehaengt) {
        if (fs.existsSync('/usr/bin/udisksctl')) {
          await execFileAsync('udisksctl', ['unmount', '-b', sauber, '--no-user-interaction'], { timeout: 6000 });
        } else {
          await execFileAsync('umount', [sauber], { timeout: 6000 });
        }
      }
      this.aktualisiereHeimatSymlinks(treffer.label, null);
      return {
        ok: true,
        code: 'os.storage.ejectSuccess',
        nachricht: osSprachDienst.t(sprache, 'os.storage.ejectSuccess', { label: treffer.label }),
      };
    } catch (err: unknown) {
      return {
        ok: false,
        code: 'os.storage.ejectFailed',
        nachricht: osSprachDienst.t(sprache, 'os.storage.ejectFailed', { reason: err instanceof Error ? err.message : 'busy' }),
      };
    }
  }
}

export const linuxStorageMonitor = new LinuxStorageMonitor();
