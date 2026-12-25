import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import {
  isAllowedLocalTarget,
  normalizeMacAddress,
  sendWakeOnLanMagicPacket,
} from '../networkHelpers.ts';

export interface PcLiveStatusResult {
  ok: true;
  targetUrl: string;
  awake: boolean;
  latencyMs: number | null;
  remoteHost?: string;
  checkedAtMs: number;
}

export interface LocalSleepExecutionResult {
  ok: boolean;
  blockedByHubGuard?: boolean;
  dryRun: boolean;
  scheduledInMs?: number;
  message: string;
}

export class CloudiaPcPowerEngine {
  /**
   * 24/7-Heim-Hub-Airbag: Verhindert technisch, dass der 1-TB-Raspberry-Pi
   * jemals versehentlich per Sleep-off-LAN schlafen gelegt wird.
   */
  public isAlwaysOnHubMachine(overrideModelText?: string): boolean {
    if (process.env.MATRIXEL_ALWAYS_ON_HUB === '1') return true;
    const model =
      overrideModelText ??
      (fs.existsSync('/proc/device-tree/model')
        ? fs.readFileSync('/proc/device-tree/model', 'utf8')
        : '');
    return /raspberry pi/i.test(model);
  }

  /**
   * Ehrlicher Live-Check ohne Schatten-Katalog:
   * Cloudia zeigt PC-Bestände NUR an, wenn der PC hier live antwortet.
   */
  public async probeRemotePc(rawUrl: string, timeoutMs = 1400): Promise<PcLiveStatusResult> {
    const cleanUrl = (rawUrl || '').trim().replace(/\/+$/, '');
    const checkedAtMs = Date.now();
    if (!cleanUrl || !isAllowedLocalTarget(cleanUrl)) {
      return {
        ok: true,
        targetUrl: cleanUrl,
        awake: false,
        latencyMs: null,
        checkedAtMs,
      };
    }

    const t0 = Date.now();
    try {
      const res = await fetch(`${cleanUrl}/api/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(Math.max(400, Math.min(5000, timeoutMs))),
      });
      if (!res.ok) {
        return { ok: true, targetUrl: cleanUrl, awake: false, latencyMs: null, checkedAtMs };
      }
      const data = (await res.json().catch(() => ({}))) as { hostname?: string };
      return {
        ok: true,
        targetUrl: cleanUrl,
        awake: true,
        latencyMs: Date.now() - t0,
        remoteHost: typeof data.hostname === 'string' ? data.hostname : undefined,
        checkedAtMs,
      };
    } catch {
      return {
        ok: true,
        targetUrl: cleanUrl,
        awake: false,
        latencyMs: null,
        checkedAtMs,
      };
    }
  }

  public async wakePc(params: {
    mac?: string;
    relayWakeUrl?: string;
  }): Promise<{ ok: boolean; normalizedMac: string | null; udpSent: boolean; relayed: boolean; message: string }> {
    const normalizedMac = params.mac?.trim() ? normalizeMacAddress(params.mac.trim()) : null;
    if (params.mac?.trim() && !normalizedMac) {
      return {
        ok: false,
        normalizedMac: null,
        udpSent: false,
        relayed: false,
        message: 'Ungültige MAC-Adresse.',
      };
    }

    let udpSent = false;
    if (normalizedMac) {
      const udp = await sendWakeOnLanMagicPacket(normalizedMac);
      udpSent = udp.sent;
    }

    let relayed = false;
    const relay = (params.relayWakeUrl || '').trim();
    if (relay && isAllowedLocalTarget(relay)) {
      try {
        const r = await fetch(relay, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(normalizedMac ? { mac: normalizedMac } : {}),
          signal: AbortSignal.timeout(4000),
        });
        relayed = r.ok;
      } catch {}
    }

    const ok = udpSent || relayed;
    return {
      ok,
      normalizedMac,
      udpSent,
      relayed,
      message: ok
        ? '⚡ Wake-on-LAN Magic Packet gesendet.'
        : 'Weck-Signal konnte nicht zugestellt werden.',
    };
  }

  public scheduleLocalSuspend(options?: {
    dryRun?: boolean;
    overrideModelText?: string;
  }): LocalSleepExecutionResult {
    const dryRun = Boolean(options?.dryRun);
    if (this.isAlwaysOnHubMachine(options?.overrideModelText)) {
      return {
        ok: false,
        blockedByHubGuard: true,
        dryRun,
        message: '🛡️ Schutz-Airbag: Dieser 24/7-Heim-Hub (Raspberry Pi) legt sich niemals per Sleep-off-LAN schlafen.',
      };
    }

    if (!dryRun) {
      const scheduledInMs = 800;
      setTimeout(() => {
        try {
          const child = spawn('systemctl', ['suspend'], {
            detached: true,
            stdio: 'ignore',
          });
          child.unref();
        } catch {}
      }, scheduledInMs);

      return {
        ok: true,
        dryRun: false,
        scheduledInMs,
        message: `💤 ${os.hostname()} wechselt in ${scheduledInMs} ms in den Energiesparmodus (Suspend).`,
      };
    }

    return {
      ok: true,
      dryRun: true,
      scheduledInMs: 0,
      message: `💤 [Trockenlauf] ${os.hostname()} bereit für Sleep-off-LAN.`,
    };
  }

  public async sendRemoteSleepOffLan(params: {
    pcBaseUrl: string;
    syncApiKey?: string;
    dryRun?: boolean;
  }): Promise<{ ok: boolean; status: number; message: string }> {
    const base = (params.pcBaseUrl || '').trim().replace(/\/+$/, '');
    if (!base || !isAllowedLocalTarget(base)) {
      return {
        ok: false,
        status: 400,
        message: 'Nur private LAN- oder Tailscale-/VPN-Adressen erlaubt.',
      };
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const key = (params.syncApiKey || process.env.MATRIXEL_HOME_SYNC_KEY || '').trim();
    if (key) {
      headers.apikey = key;
      headers.Authorization = `Bearer ${key}`;
    }

    try {
      const res = await fetch(`${base}/api/os/power/sleep`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ dryRun: Boolean(params.dryRun) }),
        signal: AbortSignal.timeout(4000),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      return {
        ok: res.ok,
        status: res.status,
        message: body.message || body.error || `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        message: err instanceof Error ? err.message : 'Ziel-PC nicht erreichbar.',
      };
    }
  }
}

export const cloudiaPcPowerEngine = new CloudiaPcPowerEngine();
