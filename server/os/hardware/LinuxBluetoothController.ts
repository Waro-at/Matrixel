import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface BluetoothGeraetInfo {
  mac: string;
  name: string;
  verbunden: boolean;
  gekoppelt: boolean;
  typ: 'controller' | 'audio' | 'eingabe' | 'sonstiges';
}

export interface LinuxBluetoothStatus {
  verfuegbar: boolean;
  adapterName: string;
  eingeschaltet: boolean;
  geraete: BluetoothGeraetInfo[];
  linuxGamepads: string[];
}

export class LinuxBluetoothController {
  private hatBluetoothctl(): boolean {
    try {
      return fs.existsSync('/usr/bin/bluetoothctl');
    } catch {
      return false;
    }
  }

  private leseKernelGamepads(): string[] {
    try {
      if (!fs.existsSync('/proc/bus/input/devices')) return [];
      const raw = fs.readFileSync('/proc/bus/input/devices', 'utf8');
      const bloecke = raw.split('\n\n');
      const gefunden: string[] = [];
      for (const b of bloecke) {
        const hatJs = /Handlers=.*\bjs\d+\b/i.test(b);
        const istPadName = /(xbox|gamepad|controller|joystick|dualshock|dualsense|8bitdo)/i.test(b);
        if (hatJs || istPadName) {
          const m = b.match(/N:\s*Name="([^"]+)"/);
          if (m && m[1] && !/motion sensors/i.test(m[1])) {
            gefunden.push(m[1]);
          }
        }
      }
      return Array.from(new Set(gefunden));
    } catch {
      return [];
    }
  }

  private errateTyp(name: string, iconLine: string): BluetoothGeraetInfo['typ'] {
    const k = `${name} ${iconLine}`.toLowerCase();
    if (/(xbox|controller|gamepad|joy|dualshock|dualsense|gaming)/.test(k)) return 'controller';
    if (/(audio|headset|headphone|speaker|airpods|buds|sound)/.test(k)) return 'audio';
    if (/(keyboard|mouse|trackpad|input)/.test(k)) return 'eingabe';
    return 'sonstiges';
  }

  public async leseStatus(): Promise<LinuxBluetoothStatus> {
    const linuxGamepads = this.leseKernelGamepads();
    let adapterVorhanden = false;
    let adapterOrdner: string[] = [];
    try {
      if (fs.existsSync('/sys/class/bluetooth')) {
        adapterOrdner = fs.readdirSync('/sys/class/bluetooth').filter((x) => x.startsWith('hci'));
        adapterVorhanden = adapterOrdner.length > 0;
      }
    } catch {
      adapterVorhanden = false;
    }

    if (!adapterVorhanden || !this.hatBluetoothctl()) {
      return {
        verfuegbar: false,
        adapterName: adapterVorhanden ? adapterOrdner[0] : 'Kein BT-Adapter',
        eingeschaltet: false,
        geraete: [],
        linuxGamepads,
      };
    }

    try {
      const [showOut, devOut] = await Promise.all([
        execFileAsync('bluetoothctl', ['show'], { timeout: 2200 }).catch(() => ({ stdout: '' })),
        execFileAsync('bluetoothctl', ['devices'], { timeout: 2200 }).catch(() => ({ stdout: '' })),
      ]);

      const eingeschaltet = /Powered:\s*yes/i.test(showOut.stdout);
      const aliasMatch = showOut.stdout.match(/Alias:\s*(.+)/i);
      const adapterName = aliasMatch?.[1]?.trim() || adapterOrdner[0] || 'Bluetooth';

      const zeilen = devOut.stdout.split('\n').filter((z) => z.trim().startsWith('Device '));
      const geraete: BluetoothGeraetInfo[] = await Promise.all(
        zeilen.slice(0, 14).map(async (z) => {
          const m = z.trim().match(/^Device\s+(([0-9A-F]{2}:){5}[0-9A-F]{2})\s*(.*)$/i);
          const mac = m?.[1] || '';
          const name = m?.[3]?.trim() || mac;
          const info = await execFileAsync('bluetoothctl', ['info', mac], { timeout: 1500 }).catch(() => ({ stdout: '' }));
          const verbunden = /Connected:\s*yes/i.test(info.stdout);
          const gekoppelt = /Paired:\s*yes/i.test(info.stdout);
          const iconMatch = info.stdout.match(/Icon:\s*(.+)/i);
          return {
            mac,
            name,
            verbunden,
            gekoppelt,
            typ: this.errateTyp(name, iconMatch?.[1] || ''),
          };
        })
      );

      geraete.sort((a, b) => Number(b.verbunden) - Number(a.verbunden) || Number(b.gekoppelt) - Number(a.gekoppelt));

      return {
        verfuegbar: true,
        adapterName,
        eingeschaltet,
        geraete,
        linuxGamepads,
      };
    } catch {
      return {
        verfuegbar: false,
        adapterName: 'Bluetooth inaktiv',
        eingeschaltet: false,
        geraete: [],
        linuxGamepads,
      };
    }
  }

  public async setzePower(ein: boolean): Promise<LinuxBluetoothStatus> {
    if (this.hatBluetoothctl()) {
      await execFileAsync('bluetoothctl', ['power', ein ? 'on' : 'off'], { timeout: 2500 }).catch(() => {});
    }
    return this.leseStatus();
  }

  public async scanneKurz(): Promise<LinuxBluetoothStatus> {
    if (this.hatBluetoothctl()) {
      await execFileAsync('bluetoothctl', ['power', 'on'], { timeout: 2000 }).catch(() => {});
      await execFileAsync('bluetoothctl', ['--timeout', '4', 'scan', 'on'], { timeout: 5500 }).catch(() => {});
    }
    return this.leseStatus();
  }

  public async verbinde(mac: string): Promise<{ ok: boolean; nachricht: string; status: LinuxBluetoothStatus }> {
    const clean = String(mac || '').trim().toUpperCase();
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(clean)) {
      return { ok: false, nachricht: 'Ungültige Bluetooth-Adresse.', status: await this.leseStatus() };
    }
    try {
      await execFileAsync('bluetoothctl', ['pair', clean], { timeout: 6000 }).catch(() => {});
      await execFileAsync('bluetoothctl', ['trust', clean], { timeout: 2500 }).catch(() => {});
      await execFileAsync('bluetoothctl', ['connect', clean], { timeout: 6500 });
      const status = await this.leseStatus();
      return { ok: true, nachricht: `Verbunden mit ${clean}`, status };
    } catch {
      const status = await this.leseStatus();
      return { ok: false, nachricht: 'Koppeln fehlgeschlagen – Gerät bitte in den Koppel-Modus versetzen.', status };
    }
  }

  public async trenne(mac: string): Promise<{ ok: boolean; nachricht: string; status: LinuxBluetoothStatus }> {
    const clean = String(mac || '').trim().toUpperCase();
    if (/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(clean)) {
      await execFileAsync('bluetoothctl', ['disconnect', clean], { timeout: 3500 }).catch(() => {});
    }
    return { ok: true, nachricht: 'Getrennt.', status: await this.leseStatus() };
  }
}

export const linuxBluetoothController = new LinuxBluetoothController();
