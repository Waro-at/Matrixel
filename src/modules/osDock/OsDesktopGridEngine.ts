import type {
  OsDockCompassDir,
  OsDockPanelRegistration,
  OsDockZoneId,
} from './osDockTypes';

export interface OsDesktopGridRect {
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
}

export interface OsDesktopGridDims {
  cols: number;
  rows: number;
  widthPx: number;
  heightPx: number;
}

/**
 * Reine OOP-Engine für das überlappungsfreie 2D-Kachel-Raster am Matrixel-Schreibtisch.
 * Jede offene Kapsel belegt ein eindeutiges Rechteck { col, row, colSpan, rowSpan }.
 * Bei Kollision weichen andere Kapseln aus (schrumpfen, rutschen oder klappen zum Leuchtstreifen ein).
 */
export class OsDesktopGridEngine {
  public computeGridDims(widthPx: number, heightPx: number): OsDesktopGridDims {
    const safeW = Math.max(320, Math.round(widthPx || 1200));
    const safeH = Math.max(320, Math.round(heightPx || 760));
    const cols = Math.max(2, Math.min(4, Math.floor(safeW / 360)));
    const rows = Math.max(2, Math.min(3, Math.floor(safeH / 240)));
    return { cols, rows, widthPx: safeW, heightPx: safeH };
  }

  public clampRect(rect: OsDesktopGridRect, dims: OsDesktopGridDims): OsDesktopGridRect {
    const colSpan = Math.max(1, Math.min(dims.cols, Math.round(rect.colSpan || 1)));
    const rowSpan = Math.max(1, Math.min(dims.rows, Math.round(rect.rowSpan || 1)));
    const col = Math.max(0, Math.min(dims.cols - colSpan, Math.round(rect.col || 0)));
    const row = Math.max(0, Math.min(dims.rows - rowSpan, Math.round(rect.row || 0)));
    return { col, row, colSpan, rowSpan };
  }

  public defaultRectForZone(zone: OsDockZoneId, dims: OsDesktopGridDims): OsDesktopGridRect {
    switch (zone) {
      case 'center-top':
        return this.clampRect({ col: 0, row: 0, colSpan: Math.min(2, dims.cols), rowSpan: 1 }, dims);
      case 'center-left':
        return this.clampRect({ col: 0, row: 1, colSpan: 1, rowSpan: 1 }, dims);
      case 'center-right':
        return this.clampRect({ col: dims.cols - 1, row: 1, colSpan: 1, rowSpan: 1 }, dims);
      case 'center-bottom':
      default:
        return this.clampRect(
          { col: Math.max(0, dims.cols - 2), row: dims.rows - 1, colSpan: Math.min(2, dims.cols), rowSpan: 1 },
          dims
        );
    }
  }

  public inferZoneFromRect(rect: OsDesktopGridRect, dims: OsDesktopGridDims): OsDockZoneId {
    const distTop = rect.row;
    const distBottom = dims.rows - (rect.row + rect.rowSpan);
    const distLeft = rect.col;
    const distRight = dims.cols - (rect.col + rect.colSpan);
    const minDist = Math.min(distTop, distBottom, distLeft, distRight);
    if (minDist === distBottom) return 'center-bottom';
    if (minDist === distLeft) return 'center-left';
    if (minDist === distRight) return 'center-right';
    return 'center-top';
  }

  public zoneForDirection(dir: OsDockCompassDir): OsDockZoneId {
    if (dir === 'north') return 'center-top';
    if (dir === 'south') return 'center-bottom';
    if (dir === 'west') return 'center-left';
    return 'center-right';
  }

  public stepEdge(
    rect: OsDesktopGridRect,
    dir: OsDockCompassDir,
    mode: 'grow' | 'shrink',
    dims: OsDesktopGridDims
  ): OsDesktopGridRect | null {
    const r = this.clampRect(rect, dims);
    if (mode === 'grow') {
      if (dir === 'east') {
        return r.col + r.colSpan < dims.cols ? { ...r, colSpan: r.colSpan + 1 } : null;
      }
      if (dir === 'west') {
        return r.col > 0 ? { ...r, col: r.col - 1, colSpan: r.colSpan + 1 } : null;
      }
      if (dir === 'south') {
        return r.row + r.rowSpan < dims.rows ? { ...r, rowSpan: r.rowSpan + 1 } : null;
      }
      return r.row > 0 ? { ...r, row: r.row - 1, rowSpan: r.rowSpan + 1 } : null;
    }

    // shrink: bei 1x1 gibt null zurück -> Kapsel klappt zum Leuchtstreifen ein
    if (dir === 'east' || dir === 'west') {
      if (r.colSpan > 1) {
        return dir === 'west'
          ? { ...r, col: r.col + 1, colSpan: r.colSpan - 1 }
          : { ...r, colSpan: r.colSpan - 1 };
      }
      if (r.rowSpan === 1) return null;
      return r;
    }
    if (r.rowSpan > 1) {
      return dir === 'north'
        ? { ...r, row: r.row + 1, rowSpan: r.rowSpan - 1 }
        : { ...r, rowSpan: r.rowSpan - 1 };
    }
    if (r.colSpan === 1) return null;
    return r;
  }

  public resizeEdgeToCell(
    startRect: OsDesktopGridRect,
    dir: OsDockCompassDir,
    targetCol: number,
    targetRow: number,
    dims: OsDesktopGridDims
  ): OsDesktopGridRect {
    const c = Math.max(0, Math.min(dims.cols - 1, targetCol));
    const r = Math.max(0, Math.min(dims.rows - 1, targetRow));
    const startRight = startRect.col + startRect.colSpan - 1;
    const startBottom = startRect.row + startRect.rowSpan - 1;

    if (dir === 'east') {
      const nextEnd = Math.max(startRect.col, c);
      return this.clampRect({ ...startRect, colSpan: nextEnd - startRect.col + 1 }, dims);
    }
    if (dir === 'west') {
      const nextStart = Math.min(startRight, c);
      return this.clampRect({ ...startRect, col: nextStart, colSpan: startRight - nextStart + 1 }, dims);
    }
    if (dir === 'south') {
      const nextEnd = Math.max(startRect.row, r);
      return this.clampRect({ ...startRect, rowSpan: nextEnd - startRect.row + 1 }, dims);
    }
    const nextStart = Math.min(startBottom, r);
    return this.clampRect({ ...startRect, row: nextStart, rowSpan: startBottom - nextStart + 1 }, dims);
  }

  /**
   * Löst alle Kollisionen auf dem 2D-Raster auf:
   * 1) Priorisierte Kapsel erhält ihr Wunsch-Rechteck garantiert.
   * 2) Andere offene Kapseln behalten ihr Rechteck, wenn frei; sonst schrumpfen sie auf ihre freien Zellen,
   *    rutschen in die nächste freie Kachel oder klappen sauber zum Leuchtstreifen ein.
   */
  public resolveCollisions(
    panelsMap: Record<string, OsDockPanelRegistration>,
    dims: OsDesktopGridDims,
    prioritizedId?: string
  ): { nextMap: Record<string, OsDockPanelRegistration>; mutated: boolean } {
    const openPanels = Object.values(panelsMap)
      .filter((p) => !p.collapsed)
      .sort((a, b) => {
        if (prioritizedId && a.id === prioritizedId) return -1;
        if (prioritizedId && b.id === prioritizedId) return 1;
        return b.lastOpenedAt - a.lastOpenedAt;
      });

    const occupied: boolean[][] = Array.from({ length: dims.rows }, () =>
      Array<boolean>(dims.cols).fill(false)
    );
    const nextMap: Record<string, OsDockPanelRegistration> = { ...panelsMap };
    let mutated = false;

    const isFree = (rect: OsDesktopGridRect): boolean => {
      for (let rr = rect.row; rr < rect.row + rect.rowSpan; rr++) {
        for (let cc = rect.col; cc < rect.col + rect.colSpan; cc++) {
          if (occupied[rr]?.[cc]) return false;
        }
      }
      return true;
    };

    const mark = (rect: OsDesktopGridRect): void => {
      for (let rr = rect.row; rr < rect.row + rect.rowSpan; rr++) {
        for (let cc = rect.col; cc < rect.col + rect.colSpan; cc++) {
          occupied[rr][cc] = true;
        }
      }
    };

    const findBestFallback = (orig: OsDesktopGridRect): OsDesktopGridRect | null => {
      // 1. Größtes freies Teil-Rechteck innerhalb des ursprünglichen Rechtecks (Schrumpfen)
      let bestSub: OsDesktopGridRect | null = null;
      let bestArea = 0;
      for (let r = orig.row; r < orig.row + orig.rowSpan; r++) {
        for (let c = orig.col; c < orig.col + orig.colSpan; c++) {
          for (let rs = 1; rs <= orig.row + orig.rowSpan - r; rs++) {
            for (let cs = 1; cs <= orig.col + orig.colSpan - c; cs++) {
              const cand = { col: c, row: r, colSpan: cs, rowSpan: rs };
              if (isFree(cand) && cs * rs > bestArea) {
                bestArea = cs * rs;
                bestSub = cand;
              }
            }
          }
        }
      }
      if (bestSub) return bestSub;

      // 2. Nächstgelegene freie Position (gleiche Größe bevorzugt, sonst 1x1)
      const origCx = orig.col + orig.colSpan / 2;
      const origCy = orig.row + orig.rowSpan / 2;
      const sizeCandidates: Array<[number, number]> = [
        [orig.colSpan, orig.rowSpan],
        [Math.min(orig.colSpan, dims.cols), 1],
        [1, Math.min(orig.rowSpan, dims.rows)],
        [1, 1],
      ];

      for (const [cs, rs] of sizeCandidates) {
        let bestCand: OsDesktopGridRect | null = null;
        let bestDist = Infinity;
        for (let r = 0; r <= dims.rows - rs; r++) {
          for (let c = 0; c <= dims.cols - cs; c++) {
            const cand = { col: c, row: r, colSpan: cs, rowSpan: rs };
            if (!isFree(cand)) continue;
            const dist = Math.hypot(c + cs / 2 - origCx, r + rs / 2 - origCy);
            if (dist < bestDist) {
              bestDist = dist;
              bestCand = cand;
            }
          }
        }
        if (bestCand) return bestCand;
      }
      return null;
    };

    for (const p of openPanels) {
      const desired = this.clampRect(
        p.gridRect || this.defaultRectForZone(p.zone, dims),
        dims
      );
      if (isFree(desired)) {
        mark(desired);
        const same =
          p.gridRect &&
          p.gridRect.col === desired.col &&
          p.gridRect.row === desired.row &&
          p.gridRect.colSpan === desired.colSpan &&
          p.gridRect.rowSpan === desired.rowSpan;
        if (!same) {
          nextMap[p.id] = { ...p, gridRect: desired, zone: this.inferZoneFromRect(desired, dims) };
          mutated = true;
        }
        continue;
      }

      const fallback = findBestFallback(desired);
      if (fallback) {
        mark(fallback);
        nextMap[p.id] = {
          ...p,
          gridRect: fallback,
          zone: this.inferZoneFromRect(fallback, dims),
        };
        mutated = true;
      } else {
        nextMap[p.id] = { ...p, collapsed: true };
        mutated = true;
      }
    }

    return { nextMap, mutated };
  }
}

export const defaultOsDesktopGridEngine = new OsDesktopGridEngine();
