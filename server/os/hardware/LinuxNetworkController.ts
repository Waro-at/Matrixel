import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface TailscalePeerInfo {
  hostname: string;
  ip: string;
  online: boolean;
}

export interface LinuxNetzwerkStatus {
  online: boolean;
  lanIp: string | null;
  aktiveVerbindung: string;
  verbindungstyp: 'ethernet' | 'wifi' | 'loopback';
  wlanSignalProzent?: number;
  tailscale: {
    installiert: boolean;
    aktiv: boolean;
    eigeneIp: string | null;
    hostname: string | null;
    peers: TailscalePeerInfo[];
  };
}

/**
 * Liest LAN/WLAN-Verbindungen (NetworkManager nmcli + Kernel-Interfaces)
 * sowie den Live-Tailscale-Mesh-Status ohne Desktop-Applet aus.
 */
export class LinuxNetworkController {
  private cache: { daten: LinuxNetzwerkStatus; gelesenAm: number } | null = null;

  private ermittleLokaleIpv4(): string | null {
    const netze = os.networkInterfaces();
    for (const [name, eintraege] of Object.entries(netze)) {
      if (!eintraege || name === 'lo' || name.startsWith('tailscale') || name.startsWith('docker')) {
        continue;
      }
      for (const adr of eintraege) {
        if (adr.family === 'IPv4' && !adr.internal) {
          return adr.address;
        }
      }
    }
    return null;
  }

  public async leseStatus(erzwingeFrisch = false): Promise<LinuxNetzwerkStatus> {
    if (!erzwingeFrisch && this.cache && Date.now() - this.cache.gelesenAm < 8_000) {
      return this.cache.daten;
    }

    const lanIp = this.ermittleLokaleIpv4();
    let aktiveVerbindung = lanIp ? 'Lokales Netzwerk' : 'Offline';
    let verbindungstyp: 'ethernet' | 'wifi' | 'loopback' = lanIp ? 'ethernet' : 'loopback';
    let wlanSignalProzent: number | undefined;

    if (fs.existsSync('/usr/bin/nmcli')) {
      try {
        const { stdout } = await execFileAsync(
          'nmcli',
          ['-t', '-f', 'TYPE,STATE,CONNECTION', 'device'],
          { timeout: 2000 }
        );
        for (const zeile of stdout.split('\n')) {
          const [typ, state, conn] = zeile.split(':');
          if (state === 'connected' && (typ === 'ethernet' || typ === 'wifi')) {
            aktiveVerbindung = conn || typ;
            verbindungstyp = typ;
            break;
          }
        }

        if (verbindungstyp === 'wifi') {
          const wifiOut = await execFileAsync(
            'nmcli',
            ['-t', '-f', 'IN-USE,SIGNAL', 'dev', 'wifi'],
            { timeout: 2500 }
          ).catch(() => ({ stdout: '' }));
          const aktivZeile = wifiOut.stdout
            .split('\n')
            .find((z) => z.trim().startsWith('*:'));
          if (aktivZeile) {
            const sig = Number(aktivZeile.split(':')[1]);
            if (Number.isFinite(sig)) wlanSignalProzent = sig;
          }
        }
      } catch {
        // Ignoriere falls NetworkManager nicht genutzt wird (z. B. systemd-networkd)
      }
    }

    const tailscale = await this.leseTailscaleStatus();

    const daten: LinuxNetzwerkStatus = {
      online: Boolean(lanIp || tailscale.aktiv),
      lanIp,
      aktiveVerbindung,
      verbindungstyp,
      wlanSignalProzent,
      tailscale,
    };
    this.cache = { daten, gelesenAm: Date.now() };
    return daten;
  }

  private async leseTailscaleStatus(): Promise<LinuxNetzwerkStatus['tailscale']> {
    if (!fs.existsSync('/usr/bin/tailscale')) {
      return { installiert: false, aktiv: false, eigeneIp: null, hostname: null, peers: [] };
    }
    try {
      const { stdout } = await execFileAsync('tailscale', ['status', '--json'], {
        timeout: 2500,
      });
      const json = JSON.parse(stdout) as {
        BackendState?: string;
        Self?: { HostName?: string; TailscaleIPs?: string[] };
        Peer?: Record<
          string,
          { HostName?: string; TailscaleIPs?: string[]; Online?: boolean }
        >;
      };
      const aktiv = json.BackendState === 'Running';
      const eigeneIp = json.Self?.TailscaleIPs?.[0] || null;
      const hostname = json.Self?.HostName || null;
      const peers: TailscalePeerInfo[] = [];

      for (const p of Object.values(json.Peer || {})) {
        const ip = p.TailscaleIPs?.[0];
        if (!ip) continue;
        peers.push({
          hostname: p.HostName || ip,
          ip,
          online: Boolean(p.Online),
        });
      }
      peers.sort((a, b) => Number(b.online) - Number(a.online) || a.hostname.localeCompare(b.hostname));

      return {
        installiert: true,
        aktiv,
        eigeneIp,
        hostname,
        peers: peers.slice(0, 12),
      };
    } catch {
      return { installiert: true, aktiv: false, eigeneIp: null, hostname: null, peers: [] };
    }
  }
}

export const linuxNetworkController = new LinuxNetworkController();
