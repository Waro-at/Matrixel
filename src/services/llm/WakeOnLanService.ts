import { getFirebaseAuthHeaders } from '../../firebase';
import { nativeFetch } from '../nativeHttp';
import { isNativeApp } from '../secureKeyStore';

export const WOL_ENABLED_STORAGE_KEY = 'matrixel_wol_enabled';
export const WOL_URL_VPN_STORAGE_KEY = 'matrixel_wol_url_vpn';
export const WOL_URL_LAN_STORAGE_KEY = 'matrixel_wol_url_lan';
export const WOL_MAC_STORAGE_KEY = 'matrixel_wol_mac';
export const WOL_DEVICES_STORAGE_KEY = 'matrixel_wol_devices_v1';

export const DEFAULT_WOL_URL_LAN = 'http://192.168.0.145:3000/api/wake-pc';
export const DEFAULT_WOL_URL_VPN = 'http://100.122.208.56:3000/api/wake-pc';
export const DEFAULT_WOL_MAC = '30:C5:99:CF:5F:DB';

export interface WolTargetDevice {
  id: string;
  name: string;
  mac: string;
}

export interface WolConfig {
  enabled: boolean;
  urlVpn: string;
  urlLan: string;
  mac: string;
  devices?: WolTargetDevice[];
}

export interface WolServiceOptions {
  defaultUrlLan?: string;
  defaultUrlVpn?: string;
  defaultMac?: string;
  directTimeoutMs?: number;
  nativeTimeoutMs?: number;
  serverTimeoutMs?: number;
}

export interface WolTriggerResult {
  ok: boolean;
  viaServer: boolean;
  viaDirect: boolean;
  detail: string;
}

/**
 * OOP-Dienst für Wake-on-LAN (LAN, Tailscale/VPN & Server-Relay).
 * Alle Timeouts und Fallback-Werte sind über den Konstruktor konfigurierbar.
 */
export class WakeOnLanService {
  private readonly listeners = new Set<() => void>();
  private readonly defaultUrlLan: string;
  private readonly defaultUrlVpn: string;
  private readonly defaultMac: string;
  private readonly directTimeoutMs: number;
  private readonly nativeTimeoutMs: number;
  private readonly serverTimeoutMs: number;

  constructor(options: WolServiceOptions = {}) {
    this.defaultUrlLan = options.defaultUrlLan ?? DEFAULT_WOL_URL_LAN;
    this.defaultUrlVpn = options.defaultUrlVpn ?? DEFAULT_WOL_URL_VPN;
    this.defaultMac = options.defaultMac ?? DEFAULT_WOL_MAC;
    this.directTimeoutMs = options.directTimeoutMs ?? 4500;
    this.nativeTimeoutMs = options.nativeTimeoutMs ?? 4000;
    this.serverTimeoutMs = options.serverTimeoutMs ?? 6000;
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore listener errors
      }
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public loadConfig(): WolConfig {
    if (typeof window === 'undefined') {
      return {
        enabled: false,
        urlVpn: this.defaultUrlVpn,
        urlLan: this.defaultUrlLan,
        mac: this.defaultMac,
        devices: [],
      };
    }
    try {
      const rawEnabled = window.localStorage.getItem(WOL_ENABLED_STORAGE_KEY);
      const rawVpn = window.localStorage.getItem(WOL_URL_VPN_STORAGE_KEY);
      const rawLan = window.localStorage.getItem(WOL_URL_LAN_STORAGE_KEY);
      const rawMac = window.localStorage.getItem(WOL_MAC_STORAGE_KEY);
      const rawDevices = window.localStorage.getItem(WOL_DEVICES_STORAGE_KEY);
      const fallbackMac = rawMac !== null ? rawMac : this.defaultMac;
      let devices: WolTargetDevice[] = [];
      if (rawDevices) {
        const parsed = JSON.parse(rawDevices);
        if (Array.isArray(parsed)) {
          devices = parsed.filter(
            (d): d is WolTargetDevice =>
              Boolean(d && typeof d.id === 'string' && typeof d.name === 'string' && typeof d.mac === 'string')
          );
        }
      }
      if (devices.length === 0 && fallbackMac && fallbackMac !== 'AA:BB:CC:DD:EE:FF') {
        devices = [{ id: 'pc-1', name: 'Heim-PC', mac: fallbackMac }];
      }
      return {
        enabled: rawEnabled === 'true',
        urlVpn: rawVpn !== null ? rawVpn : this.defaultUrlVpn,
        urlLan: rawLan !== null && rawLan !== '' ? rawLan : this.defaultUrlLan,
        mac: devices[0]?.mac || fallbackMac,
        devices,
      };
    } catch {
      return {
        enabled: false,
        urlVpn: this.defaultUrlVpn,
        urlLan: this.defaultUrlLan,
        mac: this.defaultMac,
        devices: [],
      };
    }
  }

  public saveConfig(patch: Partial<WolConfig>): WolConfig {
    const current = this.loadConfig();
    const nextDevices = patch.devices !== undefined ? patch.devices : current.devices || [];
    const primaryMac =
      patch.mac !== undefined
        ? patch.mac
        : nextDevices[0]?.mac !== undefined
        ? nextDevices[0].mac
        : current.mac;
    const next: WolConfig = {
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
      urlVpn: patch.urlVpn !== undefined ? patch.urlVpn : current.urlVpn,
      urlLan: patch.urlLan !== undefined ? patch.urlLan : current.urlLan,
      mac: primaryMac,
      devices: nextDevices,
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(WOL_ENABLED_STORAGE_KEY, next.enabled ? 'true' : 'false');
        window.localStorage.setItem(WOL_URL_VPN_STORAGE_KEY, next.urlVpn);
        window.localStorage.setItem(WOL_URL_LAN_STORAGE_KEY, next.urlLan);
        window.localStorage.setItem(WOL_MAC_STORAGE_KEY, next.mac);
        window.localStorage.setItem(WOL_DEVICES_STORAGE_KEY, JSON.stringify(nextDevices));
      } catch {
        // Ignore storage errors
      }
    }
    this.notifyListeners();
    return next;
  }

  private async sendDirect(url: string, mac: string): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.directTimeoutMs);
    try {
      if (isNativeApp()) {
        let res = await nativeFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mac ? { mac } : {}),
          signal: controller.signal,
          connectTimeout: this.nativeTimeoutMs,
          readTimeout: this.nativeTimeoutMs,
        });
        if (res.status === 405 || res.status === 404 || res.status === 400) {
          res = await nativeFetch(url, {
            method: 'GET',
            signal: controller.signal,
            connectTimeout: this.nativeTimeoutMs,
            readTimeout: this.nativeTimeoutMs,
          });
        }
        return res.status >= 200 && res.status < 400;
      }

      try {
        const corsPost = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mac ? { mac } : {}),
          cache: 'no-store',
          signal: controller.signal,
        });
        if (corsPost.ok) return true;
      } catch {
        // Fallback auf no-cors für fremde Wake-Webhooks
      }
      await fetch(url, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
      });
      return true;
    } catch {
      try {
        await fetch(url, {
          method: 'POST',
          mode: 'no-cors',
          cache: 'no-store',
        });
        return true;
      } catch {
        return false;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private async sendViaServer(mac: string, wakeUrls: string[]): Promise<{ ok: boolean; detail?: string }> {
    try {
      const authHeaders = await getFirebaseAuthHeaders();
      const res = await fetch('/api/wake-pc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          mac: mac || undefined,
          wakeUrl: wakeUrls[0] || undefined,
          wakeUrls,
        }),
        signal: AbortSignal.timeout(this.serverTimeoutMs),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        udpSent?: boolean;
        message?: string;
        error?: string;
      } | null;
      return {
        ok: Boolean(res.ok && json?.ok),
        detail: json?.message || json?.error,
      };
    } catch {
      return { ok: false };
    }
  }

  public async triggerWakePc(
    override?: Partial<WolConfig> & { targetMacs?: string[] }
  ): Promise<WolTriggerResult> {
    if (override?.targetMacs && override.targetMacs.length > 1) {
      const results = await Promise.all(
        override.targetMacs.map((m) => this.triggerWakePc({ ...override, mac: m, targetMacs: undefined }))
      );
      const anyOk = results.some((r) => r.ok);
      return {
        ok: anyOk,
        viaServer: results.some((r) => r.viaServer),
        viaDirect: results.some((r) => r.viaDirect),
        detail: results.map((r) => r.detail).join(' | '),
      };
    }

    const base = this.loadConfig();
    const singleTargetMac = override?.targetMacs?.[0] ?? override?.mac ?? base.devices?.[0]?.mac ?? base.mac;
    const cfg: WolConfig = {
      enabled: override?.enabled ?? base.enabled,
      urlVpn: (override?.urlVpn ?? base.urlVpn).trim(),
      urlLan: (override?.urlLan ?? base.urlLan).trim(),
      mac: (singleTargetMac || '').trim(),
    };

    const wakeUrls = Array.from(
      new Set([cfg.urlLan, cfg.urlVpn].filter((u) => /^https?:\/\//i.test(u)))
    );

    const [serverRes, directResults] = await Promise.all([
      this.sendViaServer(cfg.mac, wakeUrls),
      Promise.all(wakeUrls.map((u) => this.sendDirect(u, cfg.mac))),
    ]);

    const viaServer = serverRes.ok;
    const viaDirect = directResults.some(Boolean);
    const ok = viaServer || viaDirect;

    let detail = '';
    if (viaServer && viaDirect) {
      detail = 'Weck-Signal über Server & Direktverbindung gesendet.';
    } else if (viaServer) {
      detail = serverRes.detail || 'Weck-Signal über Server/LAN gesendet.';
    } else if (viaDirect) {
      detail = 'Weck-Signal direkt an Wake-Server gesendet.';
    } else {
      detail = serverRes.detail || 'Weck-Signal konnte nicht gesendet werden (URL/MAC prüfen).';
    }

    return { ok, viaServer, viaDirect, detail };
  }
}

export const defaultWakeOnLanService = new WakeOnLanService();

export function subscribeWolConfigChange(listener: () => void): () => void {
  return defaultWakeOnLanService.subscribe(listener);
}

export function loadWolConfig(): WolConfig {
  return defaultWakeOnLanService.loadConfig();
}

export function saveWolConfig(patch: Partial<WolConfig>): WolConfig {
  return defaultWakeOnLanService.saveConfig(patch);
}

export function triggerWakePc(
  override?: Partial<WolConfig> & { targetMacs?: string[] }
): Promise<WolTriggerResult> {
  return defaultWakeOnLanService.triggerWakePc(override);
}
