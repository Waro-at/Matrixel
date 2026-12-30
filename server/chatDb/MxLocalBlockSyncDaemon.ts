import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MxLinuxUserContext } from '../../src/core/chatDb/MxLinuxUserContext';
import { SyncKeyRing } from '../../src/core/sync/SyncKeyRing';
import { cloudiaPcPowerEngine } from '../os/CloudiaPcPowerEngine';
import { getScopedChatRouter, notifyLocalDbMutation } from './MxChatDbSingleton';
import { loadMxCoreAddon } from '../sync/MxCoreAddonLoader';
import { MxCoreSyncV3Runner } from './MxCoreSyncV3Runner';
import { MxLocalSyncKernelLock } from './MxLocalSyncKernelLock';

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
  state: 'disabled_on_hub' | 'waiting_for_e2ee_key' | 'paused' | 'delegated_to_native' | 'idle' | 'syncing' | 'offline';
  nativeLeaderActive?: boolean;
  nativeLeaderHolder?: string;
  paused?: boolean;
  intervalSec?: number;
  lastSyncAt: number;
  lastError: string;
  totalPushedEntries: number;
  totalPulledItems: number;
}

interface NativeSettingsFile {
  piLanUrl?: string;
  piTailscaleUrl?: string;
  syncRoomName?: string;
  syncUserId?: string;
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

  public saveLocalSyncConfig(params: {
    piLanUrl?: string;
    piTailscaleUrl?: string;
    syncUserId?: string;
  }): { ok: boolean } {
    const existing = this.readJsonSafe<NativeSettingsFile>(this.settingsPath(), {});
    if (typeof params.piLanUrl === 'string' && params.piLanUrl.trim()) {
      existing.piLanUrl = params.piLanUrl.trim();
    }
    if (typeof params.piTailscaleUrl === 'string') {
      existing.piTailscaleUrl = params.piTailscaleUrl.trim();
    }
    if (typeof params.syncUserId === 'string') {
      const cleanUid = params.syncUserId.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '');
      if (cleanUid) {
        existing.syncUserId = cleanUid;
      } else {
        delete existing.syncUserId;
      }
    }
    const target = this.settingsPath();
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(existing, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, target);
    return { ok: true };
  }

  private resolveActiveDbUserId(fallbackUsername?: string): string {
    const cfg = this.readJsonSafe<NativeSettingsFile>(this.settingsPath(), {});
    const configuredUid = String(cfg.syncUserId || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '');
    if (configuredUid) return configuredUid;

    const osUsers = this.readJsonSafe<{ activeUserId?: string }>(
      path.join(this.systemDir(), 'os-users.json'),
      {}
    );
    const osActiveUid = String(osUsers.activeUserId || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '');
    if (osActiveUid && osActiveUid !== 'gast' && osActiveUid !== 'guest') {
      return osActiveUid;
    }

    try {
      const router = getScopedChatRouter();
      const chatOwner = router.personalStore.db
        .prepare(
          "SELECT owner_user_id FROM chats WHERE deleted_at_ms IS NULL AND COALESCE(owner_user_id, '') != '' GROUP BY owner_user_id ORDER BY COUNT(*) DESC LIMIT 1"
        )
        .get() as { owner_user_id?: string } | undefined;
      const ownerUid = String(chatOwner?.owner_user_id || '').trim();
      if (ownerUid) return ownerUid;

      const userRow = router.personalStore.db
        .prepare(
          "SELECT user_id FROM users WHERE deleted_at_ms IS NULL AND COALESCE(user_id, '') != '' ORDER BY updated_at_ms DESC LIMIT 1"
        )
        .get() as { user_id?: string } | undefined;
      const dbUid = String(userRow?.user_id || '').trim();
      if (dbUid) return dbUid;
    } catch {
      // Fallback vor DB-Initialisierung
    }
    return (
      (fallbackUsername || MxLinuxUserContext.resolve().username || 'walter')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '') || 'walter'
    );
  }

  private resolvePersonalPass(keys: NativeKeysFile, activeUserId: string, linuxUser: string): string {
    const direct = (
      keys[`MX_E2EE_PERSONAL_${activeUserId.toLowerCase()}`] ||
      keys.MX_E2EE_PERSONAL_KEY ||
      keys[`MX_E2EE_PERSONAL_${linuxUser.toLowerCase()}`] ||
      ''
    ).trim();
    if (direct) return direct;
    for (const [k, v] of Object.entries(keys)) {
      if (k.startsWith('MX_E2EE_PERSONAL_') && typeof v === 'string' && v.trim()) {
        return v.trim();
      }
    }
    return '';
  }

  private resolveRoomIds(_cfg: NativeSettingsFile, userIdHint?: string): { personalOwnerId: string; familyOwnerId: string } {
    return {
      personalOwnerId: this.resolveActiveDbUserId(userIdHint),
      familyOwnerId: '',
    };
  }

  private async probeReachablePiUrl(cfg: NativeSettingsFile): Promise<string> {
    return MxCoreSyncV3Runner.probeV3Hub([
      (cfg.piLanUrl || 'http://192.168.0.145:3000').trim(),
      (cfg.piTailscaleUrl || 'http://100.122.208.56:3000').trim(),
    ]);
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
    const activeUid = this.resolveActiveDbUserId(ctx.username);
    const personalPass = this.resolvePersonalPass(keys, activeUid, ctx.username);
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
      const q = encodeURIComponent(familyOwnerId ? `${personalOwnerId},${familyOwnerId}` : personalOwnerId);
      const res = await fetch(`${baseUrl}/api/home-sync/v3/seals?user_ids=${q}`, {
        method: 'GET',
        headers: this.buildAuthHeaders(keys),
        signal: AbortSignal.timeout(4000),
      });
      const data = (await res.json()) as {
        seals?: Record<string, { sealed?: boolean; keyId?: string; canaryCipher?: string }>;
      };
      const pRaw = data.seals?.[personalOwnerId] || { sealed: false, keyId: '', canaryCipher: '' };
      const fRaw = (familyOwnerId ? data.seals?.[familyOwnerId] : undefined) || { sealed: false, keyId: '', canaryCipher: '' };

      const pMatch =
        pRaw.canaryCipher && personalPass
          ? await SyncKeyRing.canDecryptSample(pRaw.canaryCipher, personalPass)
          : null;
      const fMatch =
        fRaw.canaryCipher && housePass
          ? await SyncKeyRing.canDecryptSample(fRaw.canaryCipher, housePass)
          : null;

      return {
        ok: true,
        endpoint: baseUrl,
        personal: {
          ownerId: personalOwnerId,
          state: pRaw.sealed ? 'sealed' : 'empty',
          piKeyId: pRaw.keyId || '',
          localKeyId: localPersonalId,
          sampleCipher: pRaw.canaryCipher || '',
          matchesLocalKey: pMatch,
        },
        family: {
          ownerId: familyOwnerId,
          state: fRaw.sealed ? 'sealed' : 'empty',
          piKeyId: fRaw.keyId || '',
          localKeyId: localHouseId,
          sampleCipher: fRaw.canaryCipher || '',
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
      const res = await fetch(`${baseUrl}/api/home-sync/v3/seals`, {
        method: 'POST',
        headers: this.buildAuthHeaders(keys),
        body: JSON.stringify({
          userId: params.ownerId,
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

  public getStatus(): LocalBlockSyncStatus {
    const isHub = cloudiaPcPowerEngine.isAlwaysOnHubMachine();
    const ctx = MxLinuxUserContext.resolve();
    const cfg = this.readJsonSafe<NativeSettingsFile>(this.settingsPath(), {});
    const keys = this.readJsonSafe<NativeKeysFile>(this.keysPath(), {});
    const activeUid = this.resolveActiveDbUserId(ctx.username);
    const personalPass = this.resolvePersonalPass(keys, activeUid, ctx.username);
    const housePass = (keys.MX_E2EE_SHARED_KEY || '').trim();
    const { personalOwnerId, familyOwnerId } = this.resolveRoomIds(cfg, ctx.username);
    const router = getScopedChatRouter();
    const leader = MxLocalSyncKernelLock.checkForeignLeader(router.personalStore.dbPath);

    return {
      enabled: !isHub && Boolean(personalPass || housePass),
      isHubMachine: isHub,
      hasPersonalKey: Boolean(personalPass),
      hasHouseKey: Boolean(housePass),
      personalKeyId: this.computeKeyCheckIdSync(personalPass),
      houseKeyId: this.computeKeyCheckIdSync(housePass),
      activeEndpoint: this.activeEndpoint,
      personalOwnerId,
      familyOwnerId,
      personalOutbox: MxCoreSyncV3Runner.countOutboxForUser(router.personalStore.db, personalOwnerId),
      familyOutbox: 0,
      paused: this.isSyncPausedInDb(),
      intervalSec: this.readSyncIntervalSecFromDb(),
      nativeLeaderActive: leader.active,
      nativeLeaderHolder: leader.holder,
      state: isHub
        ? 'disabled_on_hub'
        : this.isSyncPausedInDb()
          ? 'paused'
          : leader.active && !this.running
            ? 'delegated_to_native'
            : !personalPass && !housePass
              ? 'waiting_for_e2ee_key'
              : this.state,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      totalPushedEntries: this.totalPushedEntries,
      totalPulledItems: this.totalPulledItems,
    };
  }

  public isSyncPausedInDb(): boolean {
    try {
      const router = getScopedChatRouter();
      const row = router.personalStore.db
        .prepare("SELECT val FROM os_settings WHERE key = 'home.sync.paused'")
        .get() as { val?: string } | undefined;
      return String(row?.val ?? '0') === '1';
    } catch {
      return true;
    }
  }

  public readSyncIntervalSecFromDb(): number {
    try {
      const router = getScopedChatRouter();
      const row = router.personalStore.db
        .prepare("SELECT val FROM os_settings WHERE key = 'home.sync.intervalSec'")
        .get() as { val?: string } | undefined;
      const n = Number(row?.val ?? 60);
      return Number.isFinite(n) && n >= 15 ? Math.min(3600, Math.round(n)) : 60;
    } catch {
      return 60;
    }
  }

  public setSyncScheduleInDb(paused: boolean, intervalSec?: number): LocalBlockSyncStatus {
    try {
      const router = getScopedChatRouter();
      router.personalStore.db
        .prepare("INSERT INTO os_settings(key, val) VALUES('home.sync.paused', ?) ON CONFLICT(key) DO UPDATE SET val = excluded.val")
        .run(paused ? '1' : '0');
      if (typeof intervalSec === 'number' && Number.isFinite(intervalSec) && intervalSec >= 15) {
        router.personalStore.db
          .prepare("INSERT INTO os_settings(key, val) VALUES('home.sync.intervalSec', ?) ON CONFLICT(key) DO UPDATE SET val = excluded.val")
          .run(String(Math.min(3600, Math.round(intervalSec))));
      }
      if (paused) this.state = 'paused';
      else if (this.state === 'paused') this.state = 'idle';
    } catch {}
    return this.getStatus();
  }

  private runAutoTick(maxRounds: number): void {
    if (this.isSyncPausedInDb()) {
      this.state = 'paused';
      return;
    }
    if (MxLocalSyncKernelLock.checkForeignLeader(getScopedChatRouter().personalStore.dbPath).active) {
      this.state = 'delegated_to_native';
      return;
    }
    const minGapMs = this.readSyncIntervalSecFromDb() * 1000;
    if (this.lastSyncAt > 0 && Date.now() - this.lastSyncAt < minGapMs - 1000) {
      return;
    }
    void this.triggerSyncNow(maxRounds);
  }

  public startBackgroundLoop(intervalMs = 15_000): void {
    this.start(intervalMs);
  }

  public start(intervalMs = 15_000): void {
    if (cloudiaPcPowerEngine.isAlwaysOnHubMachine()) {
      this.state = 'disabled_on_hub';
      return;
    }
    if (this.timer) return;
    setTimeout(() => {
      this.runAutoTick(60);
    }, 6_000);
    this.timer = setInterval(() => {
      this.runAutoTick(40);
    }, Math.max(10_000, intervalMs));
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async triggerSyncNow(maxDrainRounds = 120): Promise<LocalBlockSyncStatus> {
    if (cloudiaPcPowerEngine.isAlwaysOnHubMachine()) {
      this.state = 'disabled_on_hub';
      return this.getStatus();
    }
    if (this.running) return this.getStatus();

    const ctx = MxLinuxUserContext.resolve();
    const cfg = this.readJsonSafe<NativeSettingsFile>(this.settingsPath(), {});
    const keys = this.readJsonSafe<NativeKeysFile>(this.keysPath(), {});
    const activeUid = this.resolveActiveDbUserId(ctx.username);
    const personalPass = this.resolvePersonalPass(keys, activeUid, ctx.username);
    const housePass = (keys.MX_E2EE_SHARED_KEY || '').trim();

    if (!personalPass && !housePass) {
      this.state = 'waiting_for_e2ee_key';
      return this.getStatus();
    }

    const targetDbPath = getScopedChatRouter().personalStore.dbPath;
    const runGuard = MxLocalSyncKernelLock.tryAcquireRunLock(targetDbPath, 'matrixel-node-run');
    if (!runGuard.acquired) {
      this.lastError = runGuard.holder ? `Sync aktiv (${runGuard.holder})` : 'Sync läuft bereits im Partner-Prozess';
      return this.getStatus();
    }

    this.running = true;
    this.state = 'syncing';

    try {
      const addon = loadMxCoreAddon();
      if (!addon) {
        this.lastError = 'mx_core.node nicht geladen';
        this.state = 'offline';
        return this.getStatus();
      }

      const hubInfo = await MxCoreSyncV3Runner.probeV3HubInfo([
        (cfg.piLanUrl || 'http://192.168.0.145:3000').trim(),
        (cfg.piTailscaleUrl || 'http://100.122.208.56:3000').trim(),
      ]);
      if (!hubInfo) {
        this.activeEndpoint = '';
        this.state = 'offline';
        return this.getStatus();
      }

      this.activeEndpoint = hubInfo.baseUrl;
      const router = getScopedChatRouter();
      const { personalOwnerId } = this.resolveRoomIds(cfg, ctx.username);
      const headers = this.buildAuthHeaders(keys);
      const errs: string[] = [];
      let pulledV3 = 0;

      const activePersonalPass = personalPass || housePass;
      const keyCandidates = Array.from(new Set([activePersonalPass, housePass].filter(Boolean)));
      if (activePersonalPass) {
        const uRes = await MxCoreSyncV3Runner.syncUser({
          dbPath: router.personalStore.dbPath,
          db: router.personalStore.db,
          hub: hubInfo,
          headers,
          userId: personalOwnerId,
          passphrase: activePersonalPass,
          keyCandidates,
          maxPushRounds: Math.max(maxDrainRounds, 400),
        });
        this.totalPushedEntries += uRes.pushedRecords;
        this.totalPulledItems += uRes.pulledRecords;
        pulledV3 += uRes.pulledRecords;
        if (uRes.sealError) errs.push(uRes.sealError);
      }

      if (pulledV3 > 0) notifyLocalDbMutation();
      this.lastSyncAt = Date.now();
      this.lastError = errs.join(' · ');
      this.state = 'idle';
      return this.getStatus();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.state = 'offline';
    } finally {
      MxLocalSyncKernelLock.releaseRunLock(targetDbPath);
      this.running = false;
    }
    return this.getStatus();
  }
}

export const localBlockSyncDaemon = new MxLocalBlockSyncDaemon();
