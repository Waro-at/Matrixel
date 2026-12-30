import { loadMxCoreAddon, type MxCoreAddonApi } from '../sync/MxCoreAddonLoader';

export interface SqliteStatementLike {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

export interface SqliteDatabaseLike {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatementLike;
  close(): void;
}

class MxAddonSharedSqliteDb implements SqliteDatabaseLike {
  public constructor(
    private readonly dbPath: string,
    private readonly addon: MxCoreAddonApi,
    isMemory: boolean,
  ) {
    const pragma = isMemory
      ? 'PRAGMA foreign_keys = ON;'
      : 'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;';
    this.addon.sqlExec!(this.dbPath, pragma);
  }

  public exec(sql: string): void {
    this.addon.sqlExec!(this.dbPath, sql);
  }

  public prepare(sql: string): SqliteStatementLike {
    return {
      run: (...params: unknown[]) => this.addon.sqlRun!(this.dbPath, sql, params),
      get: (...params: unknown[]) => this.addon.sqlGet!(this.dbPath, sql, params),
      all: (...params: unknown[]) => this.addon.sqlAll!(this.dbPath, sql, params),
    };
  }

  public close(): void {
    this.addon.sqlClose?.(this.dbPath);
  }
}

export function openNativeSqlite(
  dbPath: string,
  onReopenInit?: (db: SqliteDatabaseLike) => void,
): SqliteDatabaseLike {
  const addon = loadMxCoreAddon();
  if (!addon?.sqlExec || !addon.sqlRun || !addon.sqlGet || !addon.sqlAll) {
    throw new Error('[MxAddonSharedSqliteDb] mx_core.node SQL-Bridge nicht verfügbar');
  }
  const isMemory = dbPath === ':memory:';
  const effectivePath = isMemory
    ? `file:mxmem_${Date.now()}_${Math.random().toString(36).slice(2)}?mode=memory&cache=shared`
    : dbPath;
  const db = new MxAddonSharedSqliteDb(effectivePath, addon, isMemory);
  if (onReopenInit) {
    try {
      onReopenInit(db);
    } catch {
      // Schema bereits vorhanden
    }
  }
  return db;
}
