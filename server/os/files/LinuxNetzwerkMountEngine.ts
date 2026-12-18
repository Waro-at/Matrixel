import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { defaultMatrixelFileGuard } from '../../core/MatrixelFileGuard.ts';

const execFileAsync = promisify(execFile);

export interface GefundenerNetzServer {
  id: string;
  name: string;
  host: string;
  vorschlagZiel: string;
  online: boolean;
  eingehaengtAls?: string;
}

export class LinuxNetzwerkMountEngine {
  private stelleNetzwerkOrdnerSicher(userId: string): { root: string; netzAbs: string } {
    const { root } = defaultMatrixelFileGuard.resolveInsideHome('', userId);
    const netzAbs = path.join(root, 'Netzwerk');
    fs.mkdirSync(netzAbs, { recursive: true });
    return { root, netzAbs };
  }

  private istMountpunktAktiv(zielAbs: string): boolean {
    try {
      const mounts = fs.readFileSync('/proc/mounts', 'utf8');
      const esc = zielAbs.replace(/ /g, '\\040');
      return mounts.split('\n').some((l) => l.split(' ')[1] === esc || l.split(' ')[1] === zielAbs);
    } catch {
      return false;
    }
  }

  public listeEingehaengte(userId: string): Array<{ name: string; relPath: string; aktiv: boolean }> {
    const { netzAbs } = this.stelleNetzwerkOrdnerSicher(userId);
    try {
      return fs
        .readdirSync(netzAbs, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .map((d) => ({
          name: d.name,
          relPath: `Netzwerk/${d.name}`,
          aktiv: this.istMountpunktAktiv(path.join(netzAbs, d.name)),
        }))
        .filter((x) => x.aktiv);
    } catch {
      return [];
    }
  }

  public async entdeckeNetzwerkServer(userId: string): Promise<{
    server: GefundenerNetzServer[];
    eingehaengt: Array<{ name: string; relPath: string; aktiv: boolean }>;
  }> {
    const eingehaengt = this.listeEingehaengte(userId);
    const gefunden: GefundenerNetzServer[] = [
      {
        id: 'pi-lan',
        name: '🍓 Matrixel 1-TB-Pi (LAN)',
        host: '192.168.0.145',
        vorschlagZiel: 'matrixel@192.168.0.145:/home/matrixel',
        online: true,
        eingehaengtAls: eingehaengt.find((e) => e.name === 'Matrixel-Pi')?.relPath,
      },
    ];
    try {
      const tsOut = await execFileAsync('tailscale', ['status', '--json'], { timeout: 2500 });
      const ts = JSON.parse(tsOut.stdout) as {
        Peer?: Record<string, { HostName?: string; TailscaleIPs?: string[]; Online?: boolean }>;
      };
      if (ts?.Peer) {
        for (const p of Object.values(ts.Peer)) {
          const ip = p.TailscaleIPs?.[0];
          const hn = (p.HostName || '').trim();
          if (!ip || !hn) continue;
          const sauberName = hn.replace(/[^a-zA-Z0-9_-]/g, '-');
          gefunden.push({
            id: `ts-${ip}`,
            name: `🌍 ${hn} (Tailscale)`,
            host: ip,
            vorschlagZiel: `matrixel@${ip}:/home/matrixel`,
            online: Boolean(p.Online),
            eingehaengtAls: eingehaengt.find((e) => e.name === sauberName)?.relPath,
          });
        }
      }
    } catch { /* ignore */ }
    return { server: gefunden, eingehaengt };
  }

  public async verbindeSshfs(
    userId: string,
    anzeigeName: string,
    quelle: string
  ): Promise<{ ok: boolean; nachricht: string; relPath?: string }> {
    const sauberName =
      String(anzeigeName || 'Server')
        .trim()
        .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '-')
        .slice(0, 40) || 'Server';
    const cleanQuelle = String(quelle || '').trim();
    if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+:\/[a-zA-Z0-9._/-]*$/.test(cleanQuelle)) {
      return { ok: false, nachricht: 'Format: user@host:/pfad' };
    }
    const { netzAbs } = this.stelleNetzwerkOrdnerSicher(userId);
    const zielAbs = path.join(netzAbs, sauberName);
    fs.mkdirSync(zielAbs, { recursive: true });
    if (this.istMountpunktAktiv(zielAbs)) {
      return { ok: true, nachricht: `🌐 Netzwerk/${sauberName}`, relPath: `Netzwerk/${sauberName}` };
    }
    try {
      await execFileAsync(
        'sshfs',
        [
          cleanQuelle,
          zielAbs,
          '-o',
          'reconnect,ServerAliveInterval=15,ServerAliveCountMax=3,StrictHostKeyChecking=accept-new,BatchMode=yes',
        ],
        { timeout: 9000 }
      );
      return { ok: true, nachricht: `🌐 Verbunden: Netzwerk/${sauberName}`, relPath: `Netzwerk/${sauberName}` };
    } catch {
      return { ok: false, nachricht: `SSHFS zu ${cleanQuelle} fehlgeschlagen.` };
    }
  }

  public async trenneNetzwerkOrdner(userId: string, ordnerName: string): Promise<{ ok: boolean; nachricht: string }> {
    const sauber = path.basename(String(ordnerName || ''));
    const { netzAbs } = this.stelleNetzwerkOrdnerSicher(userId);
    const zielAbs = path.join(netzAbs, sauber);
    try {
      await execFileAsync('fusermount3', ['-u', zielAbs], { timeout: 4000 }).catch(() =>
        execFileAsync('fusermount', ['-u', zielAbs], { timeout: 4000 })
      );
      try { fs.rmdirSync(zielAbs); } catch { /* ignore */ }
      return { ok: true, nachricht: `🔌 Getrennt: ${sauber}` };
    } catch {
      return { ok: false, nachricht: 'Ordner wird noch verwendet.' };
    }
  }
}

export const linuxNetzwerkMountEngine = new LinuxNetzwerkMountEngine();
