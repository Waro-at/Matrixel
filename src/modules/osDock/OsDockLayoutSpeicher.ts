import type { OsDesktopGridRect } from './OsDesktopGridEngine';
import {
  clampPosRatio,
  normalizeDockZoneId,
  type OsDockDepthStep,
  type OsDockPanelRegistration,
  type OsDockPersistedItem,
  type OsDockPersistedLayout,
  type OsDockRealmId,
} from './osDockTypes';

const LAYOUT_STORAGE_KEY = 'matrixel.os.dock.layout.v2';
const LEGACY_STORAGE_KEY = 'matrixel.os.dock.layout.v1';
const COL_WIDTH_STORAGE_KEY = 'matrixel.os.dock.colwidths.v1';

export interface OsDockColumnWidths {
  leftPx: number;
  rightPx: number;
}

/**
 * OOP-Speicherklasse für Positionen, Kachel-Größen, Bereiche (Spalten/Raster/Vollbühne)
 * und Seitenspalten-Breiten aller Matrixel-OS-Fenster.
 */
export class OsDockLayoutSpeicher {
  private parseRect(raw: unknown): OsDesktopGridRect | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const r = raw as Record<string, unknown>;
    const col = Number(r.col);
    const row = Number(r.row);
    const colSpan = Number(r.colSpan);
    const rowSpan = Number(r.rowSpan);
    if (![col, row, colSpan, rowSpan].every((n) => Number.isFinite(n))) return undefined;
    return {
      col: Math.max(0, Math.round(col)),
      row: Math.max(0, Math.round(row)),
      colSpan: Math.max(1, Math.round(colSpan)),
      rowSpan: Math.max(1, Math.round(rowSpan)),
    };
  }

  public normalizeRealm(raw: unknown): OsDockRealmId {
    if (raw === 'left-column' || raw === 'right-column' || raw === 'full-stage') {
      return raw;
    }
    return 'grid';
  }

  public ladeLayout(): OsDockPersistedLayout {
    if (typeof window === 'undefined') return {};
    try {
      const raw =
        window.localStorage.getItem(LAYOUT_STORAGE_KEY) ??
        window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return {};
      const out: OsDockPersistedLayout = {};
      for (const [key, item] of Object.entries(parsed as Record<string, unknown>)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const d = rec.depthStep;
        const depthStep: OsDockDepthStep | undefined =
          d === 1 || d === 2 || d === 3 ? d : undefined;
        const s = rec.pocketSpan;
        const pocketSpan =
          typeof s === 'number' && Number.isFinite(s) && s >= 1 ? Math.round(s) : undefined;
        out[key] = {
          zone: normalizeDockZoneId(rec.zone),
          posRatio: clampPosRatio(rec.posRatio, 0.5),
          collapsed: Boolean(rec.collapsed),
          expandedSize:
            rec.expandedSize === 'large'
              ? 'large'
              : rec.expandedSize === 'wide'
              ? 'wide'
              : 'half',
          pocketSpan,
          depthStep,
          realm: this.normalizeRealm(rec.realm),
          prevRealm: rec.prevRealm ? this.normalizeRealm(rec.prevRealm) : undefined,
          gridRect: this.parseRect(rec.gridRect),
          prevGridRect: this.parseRect(rec.prevGridRect),
        };
      }
      return out;
    } catch {
      return {};
    }
  }

  public speichereLayout(panels: Record<string, OsDockPanelRegistration>): void {
    if (typeof window === 'undefined') return;
    try {
      const prevSaved = this.ladeLayout();
      const out: Record<string, OsDockPersistedItem> = { ...prevSaved };
      for (const [id, p] of Object.entries(panels)) {
        out[id] = {
          zone: p.zone,
          posRatio: clampPosRatio(p.posRatio, 0.5),
          collapsed: p.collapsed,
          expandedSize: p.expandedSize,
          pocketSpan: p.pocketSpan,
          depthStep: p.depthStep,
          realm: p.realm ?? 'grid',
          prevRealm: p.prevRealm,
          gridRect: p.gridRect,
          prevGridRect: p.prevGridRect,
        };
      }
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(out));
    } catch {
      // ignore quota errors
    }
  }

  public ladeSpaltenBreiten(): OsDockColumnWidths {
    if (typeof window === 'undefined') return { leftPx: 360, rightPx: 380 };
    try {
      const raw = window.localStorage.getItem(COL_WIDTH_STORAGE_KEY);
      if (!raw) return { leftPx: 360, rightPx: 380 };
      const parsed = JSON.parse(raw) as Partial<OsDockColumnWidths>;
      return {
        leftPx: this.klemmeSpaltenBreite(Number(parsed.leftPx) || 360),
        rightPx: this.klemmeSpaltenBreite(Number(parsed.rightPx) || 380),
      };
    } catch {
      return { leftPx: 360, rightPx: 380 };
    }
  }

  public speichereSpaltenBreiten(widths: OsDockColumnWidths): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        COL_WIDTH_STORAGE_KEY,
        JSON.stringify({
          leftPx: this.klemmeSpaltenBreite(widths.leftPx),
          rightPx: this.klemmeSpaltenBreite(widths.rightPx),
        })
      );
    } catch {
      // ignore
    }
  }

  public klemmeSpaltenBreite(px: number): number {
    return Math.max(280, Math.min(640, Math.round(px)));
  }
}

export const defaultOsDockLayoutSpeicher = new OsDockLayoutSpeicher();
