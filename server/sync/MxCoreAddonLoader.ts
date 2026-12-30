import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

export interface MxCoreAddonApi {
  hubStatus(hubDbPath: string): string;
  hubPush(hubDbPath: string, bodyJson: string): string;
  hubPull(
    hubDbPath: string,
    userId: string,
    sinceSeq: number,
    targetSeq: number,
    offset: number,
    limit: number
  ): string;
  hubGetSeal(hubDbPath: string, csvUserIds: string): string;
  hubGetSeals(hubDbPath: string, csvUserIds: string): string;
  hubSetSeal(hubDbPath: string, bodyJson: string): string;
  hubUpsertSeal(hubDbPath: string, bodyJson: string): string;
  hubListUsers(hubDbPath: string): string;
  hubUpsertUser(hubDbPath: string, bodyJson: string): string;
  hubListInvites(hubDbPath: string, targetUserId: string): string;
  hubPostInvite(hubDbPath: string, bodyJson: string): string;
  hubCreateInvite(hubDbPath: string, bodyJson: string): string;
  hubAckInvite(hubDbPath: string, inviteIdOrJson: string, state?: string): string;
  hubRespondInvite(hubDbPath: string, payloadJson: string, state?: string): string;

  clientMigrate(
    dbPath: string,
    systemDir?: string,
    legacyBoardJsonPath?: string,
    activeUserIdHint?: string
  ): string;
  clientStatus(dbPath: string, userId?: string): string;
  clientEnqueueUser(dbPath: string, userId: string): string;
  clientBuildPush(dbPath: string, userId: string, passphrase: string, maxItems?: number): string;
  clientAckPush(dbPath: string, userId: string, maxOutboxSeqOrJson: number | string): string;
  clientPullWindow(dbPath: string, userId: string): string;
  clientApplyPull(dbPath: string, userId: string, pageJson: string, keysJsonOrPass: string): string;
  clientGrantEntity(
    dbPath: string,
    ownerUserId: string,
    entityKind: string,
    entityId: string,
    granteeUserId: string,
    permissionRole?: string
  ): string;
  clientMoveBlocks(
    dbPath: string,
    blockIdsJson: string,
    targetChatId: string,
    reasonLabel?: string
  ): string;
  clientUndoMove(dbPath: string, batchId: string): string;
  clientSplitChat(
    dbPath: string,
    sourceChatId: string,
    blockIdsJson: string,
    newTitle: string
  ): string;
  syncIsForeignLeaderActive?(dbPath: string): string;
  syncTryAcquireRunLock?(dbPath: string, ownerTag?: string): string;
  syncReleaseRunLock?(dbPath: string): string;
  sqlExec?(dbPath: string, sql: string): void;
  sqlRun?(dbPath: string, sql: string, params?: unknown[]): { changes: number; lastInsertRowid: number };
  sqlGet?(dbPath: string, sql: string, params?: unknown[]): Record<string, unknown> | undefined;
  sqlAll?(dbPath: string, sql: string, params?: unknown[]): Array<Record<string, unknown>>;
  sqlClose?(dbPath: string): void;
}

let cachedAddon: MxCoreAddonApi | null | undefined;

function resolveRepoRoot(): string {
  return process.cwd();
}

export function loadMxCoreAddon(): MxCoreAddonApi | null {
  if (cachedAddon !== undefined) return cachedAddon;

  const root = resolveRepoRoot();
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || "";
  const dirBase = typeof __dirname === "string" ? __dirname : root;
  const candidatePaths = [
    resPath ? path.join(resPath, "app.asar.unpacked", "native", "bin", "mx_core.node") : "",
    resPath ? path.join(resPath, "native", "bin", "mx_core.node") : "",
    path.resolve(dirBase, "..", "native", "bin", "mx_core.node").replace("app.asar", "app.asar.unpacked"),
    path.join(root, "native", "bin", "mx_core.node"),
  ].filter(Boolean);
  const buildScript = path.join(root, "scripts", "build-mx-core-node.sh");
  const reqBase = fs.existsSync(path.join(root, "package.json"))
    ? path.join(root, "package.json")
    : path.join(os.homedir(), "package.json");
  const req = createRequire(reqBase);

  const tryRequire = (): MxCoreAddonApi | null => {
    for (const candidate of candidatePaths) {
      if (!fs.existsSync(candidate)) continue;
      try {
        return req(candidate) as MxCoreAddonApi;
      } catch {
        // Nächsten Kandidaten probieren
      }
    }
    return null;
  };

  let loaded = tryRequire();
  if (!loaded && fs.existsSync(buildScript)) {
    try {
      execFileSync('bash', [buildScript], { cwd: root, stdio: 'pipe', timeout: 45_000 });
      loaded = tryRequire();
    } catch (err) {
      console.warn('[MxCoreAddonLoader] Automatischer C++20 N-API-Build fehlgeschlagen:', err);
    }
  }

  cachedAddon = loaded;
  return loaded;
}

export function resolveHubV3DbPath(): string {
  const custom = (process.env.MATRIXEL_SYNC_V3_DB_PATH || '').trim();
  if (custom) return custom;
  const vaultDir = path.join(os.homedir(), 'Matrixel-Heimat', '.sync-vault');
  fs.mkdirSync(vaultDir, { recursive: true, mode: 0o700 });
  return path.join(vaultDir, 'heim-sync-v3.sqlite');
}
