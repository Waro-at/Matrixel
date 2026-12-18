import { execFile } from 'node:child_process';
import os from 'node:os';
import { linuxSudoBroker } from '../security/LinuxSudoBroker.ts';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface PartitionInfo {
  name: string;
  pfad: string;
  groesseBytes: number;
  dateisystem: string;
  label: string;
  mountpunkt: string;
  wechselmedium: boolean;
}

export interface PhysischesLaufwerkInfo {
  name: string;
  pfad: string;
  modell: string;
  bus: string;
  groesseBytes: number;
  wechselmedium: boolean;
  systemPlatte: boolean;
  partitionen: PartitionInfo[];
}

export interface HardwareTreiberEintrag {
  slot: string;
  kategorie: string;
  geraet: string;
  kernelTreiber: string;
  kernelModule: string;
}

/**
 * 100 % kopflose Linux-Laufwerks-, Partitions- & Kernel-Treiber-Engine (kein X11/GParted nötig!).
 * Nutzt lsblk -J, lspci -nnk und UDisks2 DBus für sicheres Formatieren von USB-/SD-Wechselmedien.
 */
export class LinuxLaufwerkeUndTreiberEngine {
  public async leseLaufwerkeUndTreiber(): Promise<{
    kernelVersion: string;
    laufwerke: PhysischesLaufwerkInfo[];
    treiber: HardwareTreiberEintrag[];
  }> {
    const [lsblkOut, lspciOut] = await Promise.all([
      execFileAsync(
        'lsblk',
        ['-J', '-b', '-o', 'NAME,PATH,SIZE,FSTYPE,LABEL,MOUNTPOINT,RM,TYPE,MODEL,TRAN'],
        { timeout: 3500 }
      ).catch(() => ({ stdout: '{"blockdevices":[]}' })),
      execFileAsync('lspci', ['-nnk'], { timeout: 3500 }).catch(() => ({ stdout: '' })),
    ]);

    const laufwerke: PhysischesLaufwerkInfo[] = [];
    try {
      const parsed = JSON.parse(lsblkOut.stdout) as { blockdevices?: any[] };
      for (const dev of parsed.blockdevices || []) {
        if (dev.type !== 'disk') continue;
        const kinder = Array.isArray(dev.children) ? dev.children : [];
        const partitionen: PartitionInfo[] = kinder.map((c: any) => ({
          name: String(c.name || ''),
          pfad: String(c.path || `/dev/${c.name}`),
          groesseBytes: Number(c.size) || 0,
          dateisystem: String(c.fstype || 'raw'),
          label: String(c.label || ''),
          mountpunkt: String(c.mountpoint || ''),
          wechselmedium: Boolean(c.rm) || Boolean(dev.rm),
        }));
        const systemPlatte =
          dev.mountpoint === '/' ||
          partitionen.some((p) => p.mountpunkt === '/' || p.mountpunkt === '/boot' || p.mountpunkt === '/boot/efi');

        laufwerke.push({
          name: String(dev.name || ''),
          pfad: String(dev.path || `/dev/${dev.name}`),
          modell: String(dev.model || dev.name || 'Linux Laufwerk').trim(),
          bus: String(dev.tran || 'intern').toUpperCase(),
          groesseBytes: Number(dev.size) || 0,
          wechselmedium: Boolean(dev.rm) && !systemPlatte,
          systemPlatte,
          partitionen,
        });
      }
    } catch { /* ignore */ }

    const treiber: HardwareTreiberEintrag[] = [];
    const bloecke = lspciOut.stdout.split(/\n(?=[0-9a-fA-F]{2}:[0-9a-fA-F]{2}\.)/);
    for (const block of bloecke) {
      const zeilen = block.split('\n').map((z) => z.trim()).filter(Boolean);
      if (zeilen.length === 0) continue;
      const kopf = zeilen[0];
      const m = kopf.match(/^([0-9a-fA-F:.]+)\s+([^:]+):\s+(.+)$/);
      if (!m) continue;
      const kat = m[2].trim();
      if (/Host bridge|PCI bridge|ISA bridge|SMBus|RAM memory|IOMMU/i.test(kat)) continue;
      const drvMatch = zeilen.find((z) => z.startsWith('Kernel driver in use:'));
      const modMatch = zeilen.find((z) => z.startsWith('Kernel modules:'));
      treiber.push({
        slot: m[1],
        kategorie: kat,
        geraet: m[3].trim(),
        kernelTreiber: drvMatch ? drvMatch.replace('Kernel driver in use:', '').trim() : 'Kernel-Builtin',
        kernelModule: modMatch ? modMatch.replace('Kernel modules:', '').trim() : '—',
      });
    }

    return {
      kernelVersion: `${os.type()} ${os.release()} (${os.arch()})`,
      laufwerke,
      treiber,
    };
  }

  public async formatiereWechselmediumPartition(
    partPfad: string,
    dateisystem: 'vfat' | 'exfat' | 'ext4',
    neuesLabel: string,
    sessionToken = ''
  ): Promise<{ ok: boolean; needSudo?: boolean; nachricht: string }> {
    const cleanPfad = String(partPfad || '').trim();
    if (!/^\/dev\/(sd[a-z]\d+|mmcblk\d+p\d+)$/.test(cleanPfad)) {
      return { ok: false, nachricht: 'Nur USB-/SD-Partitionen (/dev/sdX1, /dev/mmcblkXp1) erlaubt!' };
    }
    const uebersicht = await this.leseLaufwerkeUndTreiber();
    const elternDisk = uebersicht.laufwerke.find((d) => d.partitionen.some((p) => p.pfad === cleanPfad));
    if (!elternDisk || !elternDisk.wechselmedium || elternDisk.systemPlatte) {
      return { ok: false, nachricht: 'Sicherheits-Sperre: Systemfestplatten dürfen niemals formatiert werden!' };
    }

    const sicheresLabel = String(neuesLabel || 'MATRIXEL')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 11) || 'USBSTICK';
    const blockName = cleanPfad.replace('/dev/', '');

    await execFileAsync('udisksctl', ['unmount', '-b', cleanPfad], { timeout: 5000 }).catch(() => {});
    await linuxSudoBroker.fuehreRootBefehlAus(sessionToken, '/usr/bin/umount', [cleanPfad]).catch(() => {});
    const cmd: [string, string[]] = dateisystem === 'exfat'
      ? ['/usr/sbin/mkfs.exfat', ['-n', sicheresLabel, cleanPfad]]
      : dateisystem === 'ext4'
        ? ['/usr/sbin/mkfs.ext4', ['-F', '-L', sicheresLabel, cleanPfad]]
        : ['/usr/sbin/mkfs.vfat', ['-F', '32', '-n', sicheresLabel.toUpperCase(), cleanPfad]];
    const erg = await linuxSudoBroker.fuehreRootBefehlAus(sessionToken, cmd[0], cmd[1], undefined, 45_000);
    return erg.ok
      ? { ok: true, nachricht: `✓ ${cleanPfad} (${dateisystem.toUpperCase()}) formatiert!` }
      : { ok: false, needSudo: erg.needSudo, nachricht: erg.nachricht };
  }
}

export const linuxLaufwerkeUndTreiberEngine = new LinuxLaufwerkeUndTreiberEngine();
