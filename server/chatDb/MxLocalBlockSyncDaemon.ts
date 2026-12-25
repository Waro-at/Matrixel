import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MxLinuxUserContext } from '../../src/core/chatDb/MxLinuxUserContext';
import { SyncKeyRing } from '../../src/core/sync/SyncKeyRing';
import { cloudiaPcPowerEngine } from '../os/CloudiaPcPowerEngine';
import { getScopedChatRouter, notifyLocalDbMutation } from './MxChatDbSingleton';
import { HttpBlockSyncRemotePort, MxBlockSyncWorker } from './MxBlockSyncWorker';

export interface PiRoomSealSnapshot {
  ownerId: string;
  state: 'empty' | 'sealed' | 'legacy_encrypted' | 'offline';
  piKeyId: string;
  localKeyId: string;
  sampleCipher: string;
  matchesLocalKey: boolean | null;
}

export interface LocalBlockSyncStatus {
  enabled: boolean;
  isHubMachine: boolean;
  hasPersonalKey: boolean;
  hasHouseKey: boolean;
  personalKeyId: string;
  houseKeyId: string;
  activeEndpoint: string;
  personalOwnerId: string;
  familyOwnerId: string;
  personalOutbox: number;
  familyOutbox: number;
  state: 'disabled_on_hub' | 'waiting_for_e2ee_key' | 'idle' | 'syncing' | 'offline';
  lastSyncAt: number;
  lastError: string;
  totalPushedEntries: number;
  totalPulledItems: number;
}

interface NativeSettingsFile {
  piLanUrl?: string;
  piTailscaleUrl?: string;
  syncRoomName?: string;
  syncAutoSse?: boolean;
}

interface NativeKeysFile {
  MX_E2EE_PERSONAL_KEY?: string;
  MX_E2EE_SHARED_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  [k: string]: string | undefined;
}

export class MxLocalBlockSyncDaemon {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private activeEndpoint = '';
  private state: LocalBlockSyncStatus['state'] = 'idle';
  private lastSyncAt = 0;
  private lastError = '';
  private totalPushedEntries = 0;
  private totalPulledItems = 0;

  private systemDir(): string {
    const p = path.join(os.homedir(), '.local', 'share', 'matrixel', 'system');
    fs.mkdirSync(p, { recursive: true, mode: 0o700 });
    return p;
  }

  private settingsPath(): string {
    return path.join(this.systemDir(), 'native-settings.json');
  }

  private keysPath(): string {
    return path.join(this.systemDir(), 'native-keys.json');
  }

  private readJsonSafe<T>(filePath: string, fallback: T): T {
    try {
      if (!fs.existsSync(filePath)) return fallback;
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    } catch {
      return fallback;
    }
  }

  public saveLocalE2eeKeys(params: { personalKey?: string; houseKey?: string; userId?: string }): {
    ok: boolean;
    reason?: string;
  } {
    if (cloudiaPcPowerEngine.isAlwaysOnHubMachine()) {
      return { ok: false, reason: 'Zero-Knowledge-Sperre: Der 1-TB-Pi speichert niemals E2EE-Passwörter.' };
    }
    const existing = this.readJsonSafe<NativeKeysFile>(this.keysPath(), {});
    if (typeof params.personalKey === 'string' && params.personalKey.trim().length > 0) {
      existing.MX_E2EE_PERSONAL_KEY = params.personalKey.trim();
      if (params.userId) {
        existing[`MX_E2EE_PERSONAL_${params.userId.trim().toLowerCase()}`] = params.personalKey.trim();
      }
    }
    if (typeof params.houseKey === 'string' && params.houseKey.trim().length > 0) {
      existing.MX_E2EE_SHARED_KEY = params.houseKey.trim();
    }
    const target = this.keysPath();
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(existing, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, target);
    try {
      fs.chmodSync(target, 0o600);
    } catch {}
    return { ok: true };
  }

  private resolveRoomIds(cfg: NativeSettingsFile, username: string): { personalOwnerId: string; familyOwnerId: string } {
    let slug = (cfg.syncRoomName || 'waro-heimat').trim().toLowerCase();
    if (slug.startsWith('room:')) slug = slug.slice(5);
    slug = slug.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'waro-heimat';
    const cleanUser = (username || 'user').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '') || 'user';
    return {
      personalOwnerId: 'room:matrixel-privat',
      familyOwnerId: `room:${slug}`,
    };
  }

  private async probeReachablePiUrl(cfg: NativeSettingsFile): Promise<string> {
    const candidates = [
      (cfg.piLanUrl || 'http://192.168.0.145:3000').trim().replace(/\/+$/, ''),
      (cfg.piTailscaleUrl || 'http://100.122.208.56:3000').trim().replace(/\/+$/, ''),
    ].filter(Boolean);

    for (const base of candidates) {
      try {
        const res = await fetch(`${base}/api/home-sync/v2/status`, {
          method: 'GET',
          signal: AbortSignal.timeout(4500),
        });
        if (res.ok) return base;
      } catch {
        // Fallback probieren
      }
    }
    return '';
  }

  public computeKeyCheckIdSync(passphrase: string): string {
    const clean = (passphrase || '').trim();
    if (!clean) return '';
    const hex = crypto
      .createHash('sha256')
      .update(`matrixel-e2ee-check-v1:${clean}`, 'utf8')
      .digest('hex')
      .slice(0, 4)
      .toUpperCase();
    return `#${hex}`;
  }

  private buildAuthHeaders(keys: NativeKeysFile): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const apiKey = (keys.SUPABASE_ANON_KEY || process.env.MATRIXEL_HOME_SYNC_KEY || process.env.HEIM_SYNC_SECRET || '').trim();
    if (apiKey) {
      headers.apikey = apiKey;
      headers.Authorization = `Bearer ${apiKey}`;
    }
    return headers;
  }

  public async fetchPiSealsSnapshot(): Promise<{
    ok: boolean;
    endpoint: string;
    personal: PiRoomSealSnapshot;
    family: PiRoomSealSnapshot;
  }> {
    const ctx = MxLinuxUserContext.resolve();
    const cfg = this.readJsonSafe<NativeSettingsFile>(this.settingsPath(), {});
    const keys = this.readJsonSafe<NativeKeysFile>(this.keysPath(), {});
    const personalPass = (
      keys[`MX_E2EE_PERSONAL_${ctx.username.toLowerCase()}`] ||
      keys.MX_E2EE_PERSONAL_KEY ||
      ''
    ).trim();
    const housePass = (keys.MX_E2EE_SHARED_KEY || '').trim();
    const { personalOwnerId, familyOwnerId } = this.resolveRoomIds(cfg, ctx.username);
    const localPersonalId = this.computeKeyCheckIdSync(personalPass);
    const localHouseId = this.computeKeyCheckIdSync(housePass);

    const baseUrl = await this.probeReachablePiUrl(cfg);
    if (!baseUrl) {
      return {
        ok: false,
        endpoint: '',
        personal: { ownerId: personalOwnerId, state: 'offline', piKeyId: '', localKeyId: localPersonalId, sampleCipher: '', matchesLocalKey: null },
        family: { ownerId: familyOwnerId, state: 'offline', piKeyId: '', localKeyId: localHouseId, sampleCipher: '', matchesLocalKey: null },
      };
    }

    try {
      const q = encodeURIComponent(`${personalOwnerId},${familyOwnerId}`);
      const res = await fetch(`${baseUrl}/api/home-sync/v2/seals?owner_ids=${q}`, {
        method: 'GET',
        headers: this.buildAuthHeaders(keys),
        signal: AbortSignal.timeout(4000),
      });
      const data = (await res.json()) as {
        seals?: Record<string, { state?: 'empty' | 'sealed' | 'legacy_encrypted'; keyId?: string; sampleCipher?: string }>;
      };
      const pRaw = data.seals?.[personalOwnerId] || { state: 'empty', keyId: '', sampleCipher: '' };
      const fRaw = data.seals?.[familyOwnerId] || { state: 'empty', keyId: '', sampleCipher: '' };

      const pMatch =
        pRaw.sampleCipher && personalPass
          ? await SyncKeyRing.canDecryptSample(pRaw.sampleCipher, personalPass)
          : null;
      const fMatch =
        fRaw.sampleCipher && housePass
          ? await SyncKeyRing.canDecryptSample(fRaw.sampleCipher, housePass)
          : null;

      return {
        ok: true,
        endpoint: baseUrl,
        personal: {
          ownerId: personalOwnerId,
          state: pRaw.state || 'empty',
          piKeyId: pRaw.keyId || '',
          localKeyId: localPersonalId,
          sampleCipher: pRaw.sampleCipher || '',
          matchesLocalKey: pMatch,
        },
        family: {
          ownerId: familyOwnerId,
          state: fRaw.state || 'empty',
          piKeyId: fRaw.keyId || '',
          localKeyId: localHouseId,
          sampleCipher: fRaw.sampleCipher || '',
          matchesLocalKey: fMatch,
        },
      };
    } catch {
      return {
        ok: false,
        endpoint: baseUrl,
        personal: { ownerId: personalOwnerId, state: 'offline', piKeyId: '', localKeyId: localPersonalId, sampleCipher: '', matchesLocalKey: null },
        family: { ownerId: familyOwnerId, state: 'offline', piKeyId: '', localKeyId: localHouseId, sampleCipher: '', matchesLocalKey: null },
      };
    }
  }

  public async sealRoomOnPi(params: {
    ownerId: string;
    passphrase: string;
    forceOverwrite?: boolean;
  }): Promise<{ ok: boolean; conflict?: boolean; existingKeyId?: string; keyId?: string }> {
    const pass = (params.passphrase || '').trim();
    if (!pass) return { ok: false };
    const cfg = this.readJsonSafe<NativeSettingsFile>(this.settingsPath(), {});
    const keys = this.readJsonSafe<NativeKeysFile>(this.keysPath(), {});
    const baseUrl = await this.probeReachablePiUrl(cfg);
    if (!baseUrl) return { ok: false };
    const keyId = this.computeKeyCheckIdSync(pass);
    const canaryCipher = await SyncKeyRing.createSealCanary(params.ownerId, keyId, pass);
    try {
      const res = await fetch(`${baseUrl}/api/home-sync/v2/seals`, {
        method: 'POST',
        headers: this.buildAuthHeaders(keys),
        body: JSON.stringify({
          ownerId: params.ownerId,
          keyId,
          canaryCipher,
          forceOverwrite: Boolean(params.forceOverwrite),
        }),
        signal: AbortSignal.timeout(4000),
      });
      return (await res.json()) as { ok: boolean; conflict?: boolean; existingKeyId?: string; keyId?: string };
    } catch {
      return { ok: false };
    }
  }

  private countOutbox(db: { prepare: (sql: string) => { get: () => unknown } } | null | undefined): number {
    if (!db) return 0;
    try {
      const row = db.prepare('SELECT COUNT(*) AS cnt FROM sync_outbox').get() as { cnt?: number } | undefined;
      return Number(row?.cnt ?? 0);
    } catch {
      return 0;
    }
  }

  public getStatus(): LocalBlockSyncStatus {
    const isHub = cloudiaPcPowerEngine.isAlwaysOnHubMachine();
    const ctx = MxLinuxUserContext.resolve();
    const cfg = this.readJsonSafe<NativeSettingsFile>(this.settingsPath(), {});
    const keys = this.readJsonSafe<NativeKeysFile>(this.keysPath(), {});
    const userKey =
      keys[`MX_E2EE_PERSONAL_${ctx.username.toLowerCase()}`] || keys.MX_E2EE_PERSONAL_KEY || '';
    const houseKey = keys.MX_E2EE_SHARED_KEY || '';
    const { personalOwnerId, familyOwnerId } = this.resolveRoomIds(cfg, ctx.username);
    const router = getScopedChatRouter();

    return {
      enabled: !isHub && !router.isGuest,
      isHubMachine: isHub,
      hasPersonalKey: Boolean(userKey.trim()),
      hasHouseKey: Boolean(houseKey.trim()),
      personalKeyId: this.computeKeyCheckIdSync(userKey),
      houseKeyId: this.computeKeyCheckIdSync(houseKey),
      activeEndpoint: this.activeEndpoint,
      personalOwnerId,
      familyOwnerId,
      personalOutbox: this.countOutbox(router.personalStore?.db),
      familyOutbox: 0,
      state: isHub ? 'disabled_on_hub' : !userKey.trim() && !houseKey.trim() ? 'waiting_for_e2ee_key' : this.state,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      totalPushedEntries: this.totalPushedEntries,
      totalPulledItems: this.totalPulledItems,
    };
  }

  public startBackgroundLoop(intervalMs = 12_000): void {
    if (cloudiaPcPowerEngine.isAlwaysOnHubMachine()) {
      this.state = 'disabled_on_hub';
      return;
    }
    if (this.timer) return;
    setTimeout(() => {
      void this.triggerSyncNow(20);
    }, 2500).unref?.();
    this.timer = setInterval(() => {
      void this.triggerSyncNow(6);
    }, intervalMs);
    this.timer.unref?.();
  }

  public async triggerSyncNow(maxDrainRounds = 30): Promise<LocalBlockSyncStatus> {
    if (cloudiaPcPowerEngine.isAlwaysOnHubMachine()) {
      this.state = 'disabled_on_hub';
      return this.getStatus();
    }
    if (this.running) return this.getStatus();

    const router = getScopedChatRouter();
    if (router.isGuest) return this.getStatus();

    const ctx = MxLinuxUserContext.resolve();
    const cfg = this.readJsonSafe<NativeSettingsFile>(this.settingsPath(), {});
    const keys = this.readJsonSafe<NativeKeysFile>(this.keysPath(), {});
    const personalPass = (
      keys[`MX_E2EE_PERSONAL_${ctx.username.toLowerCase()}`] ||
      keys.MX_E2EE_PERSONAL_KEY ||
      ''
    ).trim();
    const housePass = (keys.MX_E2EE_SHARED_KEY || '').trim();

    if (!personalPass && !housePass) {
      this.state = 'waiting_for_e2ee_key';
      return this.getStatus();
    }

    this.running = true;
    this.state = 'syncing';
    try {
      const baseUrl = await this.probeReachablePiUrl(cfg);
      if (!baseUrl) {
        this.activeEndpoint = '';
        this.state = 'offline';
        return this.getStatus();
      }
      this.activeEndpoint = baseUrl;

      const keyRing = new SyncKeyRing();
      keyRing.configure({
        enabled: true,
        housePassphrase: housePass || personalPass,
        personalByUser: { [ctx.username.toLowerCase()]: personalPass || housePass },
        legacyFallbackPassphrase: personalPass || housePass,
      });

      const apiKey = (keys.SUPABASE_ANON_KEY || process.env.HEIM_SYNC_SECRET || '').trim();
      const remote = new HttpBlockSyncRemotePort({
        primaryUrl: (cfg.piLanUrl || 'http://192.168.0.145:3000').trim(),
        fallbackUrl: (cfg.piTailscaleUrl || 'http://100.122.208.56:3000').trim(),
        apiKey,
        timeoutMs: 12_000,
      });
      const { personalOwnerId, familyOwnerId } = this.resolveRoomIds(cfg, ctx.username);
      let pulledAny = 0;

      const sealsSnap = await this.fetchPiSealsSnapshot();
      const mismatchErrors: string[] = [];
      const activePersonalPass = personalPass || housePass;

      if (activePersonalPass) {
        const pSeal = sealsSnap.personal;
        if (pSeal.sampleCipher && !(await SyncKeyRing.canDecryptSample(pSeal.sampleCipher, activePersonalPass))) {
          mismatchErrors.push(
            `Mein Raum (${personalOwnerId}): Lokaler Schlüssel ${this.computeKeyCheckIdSync(activePersonalPass)} passt nicht zu Pi ${pSeal.piKeyId || '(verschlüsselt)'}`
          );
        } else {
          if (!pSeal.piKeyId) {
            await this.sealRoomOnPi({ ownerId: personalOwnerId, passphrase: activePersonalPass });
          }
          const pWorker = new MxBlockSyncWorker(
            router.personalStore,
            remote,
            keyRing,
            personalOwnerId,
            `personal:${ctx.username.toLowerCase()}`
          );
          for (let i = 0; i < maxDrainRounds; i++) {
            const pushed = await pWorker.pushPendingOutbox(350);
            this.totalPushedEntries += pushed.pushedEntries;
            if (pushed.pushedEntries === 0 || this.countOutbox(router.personalStore.db) === 0) break;
          }
          const pPull = await pWorker.pullAndApplyDelta(600);
          this.totalPulledItems += pPull.appliedChats + pPull.appliedBlocks;
          pulledAny += pPull.appliedChats + pPull.appliedBlocks;
        }
      }

      if (pulledAny > 0) notifyLocalDbMutation();
      this.lastSyncAt = Date.now();
      this.lastError = mismatchErrors.join(' · ');
      this.state = 'idle';
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.state = 'offline';
    } finally {
      this.running = false;
    }
    return this.getStatus();
  }
}

export const localBlockSyncDaemon = new MxLocalBlockSyncDaemon();
