import fs from 'fs';
import os from 'os';
import path from 'path';

export type HeimSyncTabelle = 'conversations' | 'messages';

export interface HeimSyncAbfrageOptionen {
  filters: Array<{ field: string; op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in'; value: string }>;
  orders: Array<{ field: string; ascending: boolean }>;
  limit?: number;
  offset?: number;
}

export class HeimSyncTresorEngine {
  private readonly tresorOrdner: string;
  private readonly backupOrdner: string;
  private cache: Record<HeimSyncTabelle, Map<string, Record<string, unknown>>> | null = null;
  private letzterBackupTag = '';

  constructor(basisOrdner?: string) {
    const base = basisOrdner || path.join(os.homedir(), 'Matrixel-Heimat', '.sync-vault');
    this.tresorOrdner = base;
    this.backupOrdner = path.join(base, 'backups');
  }

  private ladeSpeicher(): Record<HeimSyncTabelle, Map<string, Record<string, unknown>>> {
    if (this.cache) return this.cache;
    fs.mkdirSync(this.tresorOrdner, { recursive: true });
    fs.mkdirSync(this.backupOrdner, { recursive: true });

    const ladeTabelle = (table: HeimSyncTabelle): Map<string, Record<string, unknown>> => {
      const file = path.join(this.tresorOrdner, `${table}.json`);
      const map = new Map<string, Record<string, unknown>>();
      if (!fs.existsSync(file)) return map;
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
        if (Array.isArray(parsed)) {
          for (const row of parsed) {
            if (row && typeof row === 'object' && typeof (row as { id?: unknown }).id === 'string') {
              map.set((row as { id: string }).id, row as Record<string, unknown>);
            }
          }
        }
      } catch {}
      return map;
    };

    this.cache = {
      conversations: ladeTabelle('conversations'),
      messages: ladeTabelle('messages'),
    };
    return this.cache;
  }

  private schreibeTabelle(table: HeimSyncTabelle): void {
    const db = this.ladeSpeicher();
    const rows = Array.from(db[table].values());
    const target = path.join(this.tresorOrdner, `${table}.json`);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(rows), 'utf8');
    fs.renameSync(tmp, target);
    this.pruefeTaeglichesBackup();
  }

  private pruefeTaeglichesBackup(): void {
    const heute = new Date().toISOString().slice(0, 10);
    if (this.letzterBackupTag === heute) return;
    const tagesOrdner = path.join(this.backupOrdner, heute);
    if (!fs.existsSync(tagesOrdner)) {
      fs.mkdirSync(tagesOrdner, { recursive: true });
      for (const table of ['conversations', 'messages'] as const) {
        const src = path.join(this.tresorOrdner, `${table}.json`);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(tagesOrdner, `${table}.json`));
        }
      }
      this.bereinigeAlteBackups(14);
    }
    this.letzterBackupTag = heute;
  }

  private bereinigeAlteBackups(behalteTage: number): void {
    try {
      const dirs = fs
        .readdirSync(this.backupOrdner)
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      while (dirs.length > behalteTage) {
        const aeltester = dirs.shift();
        if (aeltester) {
          fs.rmSync(path.join(this.backupOrdner, aeltester), { recursive: true, force: true });
        }
      }
    } catch {}
  }

  private passtZuFiltern(
    row: Record<string, unknown>,
    filters: HeimSyncAbfrageOptionen['filters']
  ): boolean {
    for (const f of filters) {
      const rawVal = row[f.field];
      const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
      const numRow = Number(rawVal);
      const numCmp = Number(f.value);
      const bothNum = Number.isFinite(numRow) && Number.isFinite(numCmp) && f.value !== '';

      switch (f.op) {
        case 'eq':
          if (bothNum ? numRow !== numCmp : strVal !== f.value) return false;
          break;
        case 'neq':
          if (bothNum ? numRow === numCmp : strVal === f.value) return false;
          break;
        case 'gt':
          if (!(bothNum ? numRow > numCmp : strVal > f.value)) return false;
          break;
        case 'gte':
          if (!(bothNum ? numRow >= numCmp : strVal >= f.value)) return false;
          break;
        case 'lt':
          if (!(bothNum ? numRow < numCmp : strVal < f.value)) return false;
          break;
        case 'lte':
          if (!(bothNum ? numRow <= numCmp : strVal <= f.value)) return false;
          break;
        case 'in': {
          const inner = f.value.replace(/^\(|\)$/g, '');
          const parts = inner
            .split(',')
            .map((s) => s.trim().replace(/^"(.*)"$/, '$1'))
            .filter(Boolean);
          if (!parts.includes(strVal)) return false;
          break;
        }
      }
    }
    return true;
  }

  public abfragen(table: HeimSyncTabelle, opts: HeimSyncAbfrageOptionen): Record<string, unknown>[] {
    const db = this.ladeSpeicher();
    const rows = Array.from(db[table].values()).filter((r) => this.passtZuFiltern(r, opts.filters));

    if (opts.orders.length > 0) {
      rows.sort((a, b) => {
        for (const ord of opts.orders) {
          const va = a[ord.field];
          const vb = b[ord.field];
          if (va === vb) continue;
          const na = Number(va);
          const nb = Number(vb);
          const cmp =
            Number.isFinite(na) && Number.isFinite(nb)
              ? na - nb
              : String(va ?? '').localeCompare(String(vb ?? ''));
          if (cmp !== 0) return ord.ascending ? cmp : -cmp;
        }
        return 0;
      });
    }

    const start = opts.offset && opts.offset > 0 ? opts.offset : 0;
    const end = opts.limit && opts.limit > 0 ? start + opts.limit : undefined;
    return rows.slice(start, end);
  }

  public speichernOderAktualisieren(
    table: HeimSyncTabelle,
    payload: Record<string, unknown> | Array<Record<string, unknown>>
  ): Record<string, unknown>[] {
    const db = this.ladeSpeicher();
    const items = Array.isArray(payload) ? payload : [payload];
    const written: Record<string, unknown>[] = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const id =
        typeof item.id === 'string' && item.id
          ? item.id
          : `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const prev = db[table].get(id) || {};
      const merged = { ...prev, ...item, id };
      db[table].set(id, merged);
      written.push(merged);
    }
    this.schreibeTabelle(table);
    return written;
  }

  public aendern(
    table: HeimSyncTabelle,
    patch: Record<string, unknown>,
    filters: HeimSyncAbfrageOptionen['filters']
  ): Record<string, unknown>[] {
    const db = this.ladeSpeicher();
    const updated: Record<string, unknown>[] = [];
    for (const [id, row] of db[table].entries()) {
      if (this.passtZuFiltern(row, filters)) {
        const next = { ...row, ...patch, id };
        db[table].set(id, next);
        updated.push(next);
      }
    }
    if (updated.length > 0) this.schreibeTabelle(table);
    return updated;
  }

  public loeschen(
    table: HeimSyncTabelle,
    filters: HeimSyncAbfrageOptionen['filters']
  ): number {
    const db = this.ladeSpeicher();
    let count = 0;
    for (const [id, row] of db[table].entries()) {
      if (this.passtZuFiltern(row, filters)) {
        db[table].delete(id);
        count++;
      }
    }
    if (count > 0) this.schreibeTabelle(table);
    return count;
  }

  public holeStatus() {
    const db = this.ladeSpeicher();
    let backupCount = 0;
    try {
      backupCount = fs.readdirSync(this.backupOrdner).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).length;
    } catch {}
    return {
      ok: true,
      vaultDir: this.tresorOrdner,
      conversations: db.conversations.size,
      messages: db.messages.size,
      dailyBackups: backupCount,
    };
  }
}

export const heimSyncTresorEngine = new HeimSyncTresorEngine();
