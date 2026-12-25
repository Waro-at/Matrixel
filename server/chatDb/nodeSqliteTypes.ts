import { createRequire } from 'node:module';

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

const runtimeReqBase =
  typeof __filename === 'string' && __filename.length > 0 ? __filename : import.meta.url;
const esmRequire = createRequire(runtimeReqBase);

export function openNativeSqlite(dbPath: string): SqliteDatabaseLike {
  const sqliteMod = esmRequire('node:sqlite') as {
    DatabaseSync: new (path: string) => SqliteDatabaseLike;
  };
  const db = new sqliteMod.DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  return db;
}
