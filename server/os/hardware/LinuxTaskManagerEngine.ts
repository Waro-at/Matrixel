import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const GESCHUETZT = new Set([
  'systemd', 'init', 'Xorg', 'Xwayland', 'cage', 'seatd',
  'pipewire', 'wireplumber', 'pulseaudio', 'NetworkManager',
  'bluetoothd', 'tailscaled', 'sshd', 'node', 'tsx',
]);

export class LinuxTaskManagerEngine {
  private leseCpuTemp(): number | null {
    try {
      const root = '/sys/class/hwmon';
      if (fs.existsSync(root)) {
        for (const h of fs.readdirSync(root)) {
          const np = path.join(root, h, 'name');
          const tp = path.join(root, h, 'temp1_input');
          if (fs.existsSync(np) && fs.existsSync(tp)) {
            const n = fs.readFileSync(np, 'utf8').trim();
            if (/(k10temp|coretemp|cpu_thermal|zenpower)/i.test(n)) {
              const v = Number(fs.readFileSync(tp, 'utf8').trim());
              if (v > 1000) return Math.round(v / 1000);
            }
          }
        }
      }
    } catch { /* ignore */ }
    return null;
  }

  private async leseGpuStatus() {
    try {
      const drm = '/sys/class/drm';
      if (fs.existsSync(drm)) {
        for (const k of fs.readdirSync(drm).filter((x) => /^card\d+$/.test(x))) {
          const dev = path.join(drm, k, 'device');
          const vt = path.join(dev, 'mem_info_vram_total');
          const vu = path.join(dev, 'mem_info_vram_used');
          if (fs.existsSync(vt) && fs.existsSync(vu)) {
            const totalMb = Math.round(Number(fs.readFileSync(vt, 'utf8').trim()) / 1048576);
            const usedMb = Math.round(Number(fs.readFileSync(vu, 'utf8').trim()) / 1048576);
            const bp = path.join(dev, 'gpu_busy_percent');
            const busy = fs.existsSync(bp) ? Number(fs.readFileSync(bp, 'utf8').trim()) || 0 : 0;
            let temp: number | undefined;
            const hw = path.join(dev, 'hwmon');
            if (fs.existsSync(hw)) {
              const sub = fs.readdirSync(hw)[0];
              if (sub && fs.existsSync(path.join(hw, sub, 'temp1_input'))) {
                temp = Math.round(Number(fs.readFileSync(path.join(hw, sub, 'temp1_input'), 'utf8').trim()) / 1000);
              }
            }
            return {
              erkannt: true,
              modell: 'AMD Radeon GPU (Linux DRM)',
              auslastungProzent: busy,
              vramBelegtMb: usedMb,
              vramGesamtMb: totalMb,
              temperaturGrad: temp,
            };
          }
        }
      }
    } catch { /* ignore */ }
    return { erkannt: false, modell: 'Linux Grafik', auslastungProzent: 0, vramBelegtMb: 0, vramGesamtMb: 0 };
  }

  public async leseSnapshot() {
    const cpus = os.cpus();
    const kerne = Math.max(1, cpus.length);
    const load1 = os.loadavg()[0] || 0;
    const totalMem = os.totalmem();
    const usedMem = Math.max(0, totalMem - os.freemem());
    const [gpu, psOut] = await Promise.all([
      this.leseGpuStatus(),
      execFileAsync('ps', ['-eo', 'pid=,pcpu=,rss=,comm=', '--sort=-pcpu'], { timeout: 2500 }).catch(() => ({ stdout: '' })),
    ]);

    const meinPid = process.pid;
    const prozesse = psOut.stdout
      .split('\n')
      .map((z) => z.trim())
      .filter(Boolean)
      .slice(0, 28)
      .map((z) => {
        const m = z.match(/^(\d+)\s+([0-9.]+)\s+(\d+)\s+(.+)$/);
        const pid = Number(m?.[1]) || 0;
        const name = (m?.[4] || 'proc').trim();
        return {
          pid,
          name,
          cpuProzent: Math.round((Number(m?.[2]) || 0) * 10) / 10,
          ramMb: Math.round((Number(m?.[3]) || 0) / 1024),
          schuetzenwert: pid <= 2 || pid === meinPid || GESCHUETZT.has(name),
        };
      })
      .filter((p) => p.pid > 0);

    return {
      hostname: os.hostname(),
      uptimeSekunden: Math.round(os.uptime()),
      cpuModell: cpus[0]?.model?.trim() || 'Linux CPU',
      cpuKerne: kerne,
      cpuLoad1m: Math.round(load1 * 100) / 100,
      cpuProzent: Math.min(100, Math.round((load1 / kerne) * 100)),
      cpuTempGrad: this.leseCpuTemp(),
      ramGesamtMb: Math.round(totalMem / 1048576),
      ramBelegtMb: Math.round(usedMem / 1048576),
      ramProzent: Math.round((usedMem / Math.max(1, totalMem)) * 100),
      gpu,
      prozesse,
    };
  }

  public async beendeProzess(pid: number): Promise<{ ok: boolean; nachricht: string }> {
    const ziel = Math.round(Number(pid));
    if (!Number.isFinite(ziel) || ziel <= 100 || ziel === process.pid) {
      return { ok: false, nachricht: 'Systemprozess ist geschützt.' };
    }
    try {
      const commPfad = `/proc/${ziel}/comm`;
      if (fs.existsSync(commPfad) && GESCHUETZT.has(fs.readFileSync(commPfad, 'utf8').trim())) {
        return { ok: false, nachricht: 'Systemdienst ist geschützt.' };
      }
      process.kill(ziel, 'SIGTERM');
      return { ok: true, nachricht: `✓ PID ${ziel} beendet.` };
    } catch {
      return { ok: false, nachricht: 'Beenden nicht erlaubt oder bereits beendet.' };
    }
  }
}

export const linuxTaskManagerEngine = new LinuxTaskManagerEngine();
