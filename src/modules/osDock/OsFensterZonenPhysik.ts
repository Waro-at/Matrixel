import {
  defaultOsDesktopGridEngine,
  type OsDesktopGridDims,
  type OsDesktopGridRect,
} from './OsDesktopGridEngine';
import type { OsDockCompassDir, OsDockRealmId, OsDockZoneId } from './osDockTypes';

export type OsFensterDragOutcome =
  | { kind: 'grid-place'; rect: OsDesktopGridRect; label: string }
  | { kind: 'collapse'; wall: OsDockZoneId; label: string }
  | { kind: 'realm-switch'; targetRealm: OsDockRealmId; fallbackRect?: OsDesktopGridRect; label: string }
  | { kind: 'chat-drop'; label: string };

export interface OsActiveDragFeedback {
  panelId: string;
  panelTitle: string;
  panelIcon?: string;
  outcome: OsFensterDragOutcome;
}

const ANSCHLAG_OUTER_PX = 18;
const ANSCHLAG_TOP_BOTTOM_PX = 15;
const EINFALT_ZONE_PX = 56;
const EINFALT_TOP_BOTTOM_PX = 50;

/**
 * Reine OOP-Physik-Engine für das 3-Stufen-Ziehen aller Matrixel-Fenster in alle 4 Richtungen:
 * 1) Im Fenster / Raster loslassen = Verkleinern / Vergrößern / Platzieren
 * 2) Innere Randzone = Zum Leuchtstreifen einfalten
 * 3) Bis zum Anschlag / ins Nachbarfenster ziehen = Bereichswechsel (Linke Spalte, Rechte Spalte, Vollbühne, Unterdock)
 * + Höchste Priorität: Ziehen aufs 💬 Chat-Icon!
 */
export class OsFensterZonenPhysik {
  public pruefeChatDropZiel(clientX: number, clientY: number): boolean {
    if (typeof document === 'undefined') return false;
    const targets = document.querySelectorAll<HTMLElement>('[data-mx-chat-drop-target="true"]');
    const pad = 14;
    for (const el of Array.from(targets)) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (
        clientX >= r.left - pad &&
        clientX <= r.right + pad &&
        clientY >= r.top - pad &&
        clientY <= r.bottom + pad
      ) {
        return true;
      }
    }
    return false;
  }

  public punktZuRasterZelle(
    clientX: number,
    clientY: number,
    stageRect: DOMRect,
    dims: OsDesktopGridDims
  ): { col: number; row: number } {
    if (stageRect.width <= 0 || stageRect.height <= 0) return { col: 0, row: 0 };
    const relX = Math.max(0, Math.min(0.9999, (clientX - stageRect.left) / stageRect.width));
    const relY = Math.max(0, Math.min(0.9999, (clientY - stageRect.top) / stageRect.height));
    return {
      col: Math.floor(relX * dims.cols),
      row: Math.floor(relY * dims.rows),
    };
  }

  private pruefeAussenZonen(
    clientX: number,
    clientY: number,
    stageRect: DOMRect,
    dims: OsDesktopGridDims
  ): OsFensterDragOutcome | null {
    const dLeft = clientX - stageRect.left;
    const dRight = stageRect.right - clientX;
    const dTop = clientY - stageRect.top;
    const dBottom = stageRect.bottom - clientY;

    // STUFE 3: Bis zum Anschlag / über den Rand ins Nachbarfenster -> Bereichswechsel!
    if (dLeft <= ANSCHLAG_OUTER_PX) {
      return {
        kind: 'realm-switch',
        targetRealm: 'left-column',
        label: '◧ Bereichswechsel: Linke Spalte',
      };
    }
    if (dRight <= ANSCHLAG_OUTER_PX) {
      return {
        kind: 'realm-switch',
        targetRealm: 'right-column',
        label: '◨ Bereichswechsel: Rechte Spalte',
      };
    }
    if (dTop <= ANSCHLAG_TOP_BOTTOM_PX) {
      return {
        kind: 'realm-switch',
        targetRealm: 'full-stage',
        label: '⬚ Bereichswechsel: Voll im Hauptteil',
      };
    }
    if (dBottom <= ANSCHLAG_TOP_BOTTOM_PX) {
      return {
        kind: 'grid-place',
        rect: {
          col: 0,
          row: Math.max(0, dims.rows - 1),
          colSpan: dims.cols,
          rowSpan: 1,
        },
        label: '⬓ Bereichswechsel: Breite untere Schublade',
      };
    }

    // STUFE 2: Innere Randzone vor dem Anschlag -> Zum Leuchtstreifen einfalten!
    const candidates: Array<{ wall: OsDockZoneId; dist: number; label: string }> = [];
    if (dLeft <= EINFALT_ZONE_PX) {
      candidates.push({ wall: 'center-left', dist: dLeft, label: '✨ Links zum Leuchtstreifen einfalten' });
    }
    if (dRight <= EINFALT_ZONE_PX) {
      candidates.push({ wall: 'center-right', dist: dRight, label: '✨ Rechts zum Leuchtstreifen einfalten' });
    }
    if (dTop <= EINFALT_TOP_BOTTOM_PX) {
      candidates.push({ wall: 'center-top', dist: dTop, label: '✨ Oben zum Leuchtstreifen einfalten' });
    }
    if (dBottom <= EINFALT_TOP_BOTTOM_PX) {
      candidates.push({ wall: 'center-bottom', dist: dBottom, label: '✨ Unten zum Leuchtstreifen einfalten' });
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.dist - b.dist);
      return { kind: 'collapse', wall: candidates[0].wall, label: candidates[0].label };
    }
    return null;
  }

  /**
   * Ziehen über Titel-Leuchtkapsel ODER Fassen mitten im Fenster (aus Raster, Seitenspalte oder Vollbühne).
   */
  public bewerteFensterVerschieben(params: {
    clientX: number;
    clientY: number;
    stageRect: DOMRect;
    dims: OsDesktopGridDims;
    startRect: OsDesktopGridRect;
    colOffset: number;
    rowOffset: number;
  }): OsFensterDragOutcome {
    const { clientX, clientY, stageRect, dims, startRect, colOffset, rowOffset } = params;
    if (this.pruefeChatDropZiel(clientX, clientY)) {
      return { kind: 'chat-drop', label: '💬 Loslassen: Mit KI im Chat über dieses Fenster sprechen' };
    }

    const outer = this.pruefeAussenZonen(clientX, clientY, stageRect, dims);
    if (outer) return outer;

    const cell = this.punktZuRasterZelle(clientX, clientY, stageRect, dims);
    const rect = defaultOsDesktopGridEngine.clampRect(
      {
        col: cell.col - colOffset,
        row: cell.row - rowOffset,
        colSpan: startRect.colSpan,
        rowSpan: startRect.rowSpan,
      },
      dims
    );
    return {
      kind: 'grid-place',
      rect,
      label: '⊞ Im Schreibtisch-Raster platzieren',
    };
  }

  /**
   * Ziehen einer der 4 Fensterkanten (north, south, east, west) in alle 4 Richtungen:
   * - Im Fenster loslassen -> Verkleinern / Vergrößern
   * - An den Rand (außen oder gegenüberliegende Fensterkante) -> Einfalten
   * - Bis zum Anschlag / über das Fenster hinaus durchgezogen -> Bereichswechsel!
   */
  public bewerteKantenZug(params: {
    clientX: number;
    clientY: number;
    dir: OsDockCompassDir;
    startRect: OsDesktopGridRect;
    stageRect: DOMRect;
    dims: OsDesktopGridDims;
  }): OsFensterDragOutcome {
    const { clientX, clientY, dir, startRect, stageRect, dims } = params;

    if (this.pruefeChatDropZiel(clientX, clientY)) {
      return { kind: 'chat-drop', label: '💬 Loslassen: Mit KI im Chat über dieses Fenster sprechen' };
    }

    // 1) Äußere Bühnen-Ränder (Anschlag = Bereichswechsel, Randzone = Einfalten)
    const outer = this.pruefeAussenZonen(clientX, clientY, stageRect, dims);
    if (outer) return outer;

    // 2) Nach innen ziehen über das eigene Fenster hinweg (Verkleinern -> Einfalten -> Durchziehen = Bereichswechsel!)
    const cellW = stageRect.width / Math.max(1, dims.cols);
    const cellH = stageRect.height / Math.max(1, dims.rows);
    const panelLeft = stageRect.left + startRect.col * cellW;
    const panelRight = stageRect.left + (startRect.col + startRect.colSpan) * cellW;
    const panelTop = stageRect.top + startRect.row * cellH;
    const panelBottom = stageRect.top + (startRect.row + startRect.rowSpan) * cellH;
    const overPullPx = 46;

    if (dir === 'east') {
      // Rechte Kante nach links gezogen
      if (clientX < panelLeft - overPullPx) {
        return { kind: 'realm-switch', targetRealm: 'left-column', label: '◧ Bereichswechsel: Linke Spalte' };
      }
      if (clientX <= panelLeft + cellW * 0.32) {
        return { kind: 'collapse', wall: 'center-left', label: '✨ Nach links zum Leuchtstreifen einfalten' };
      }
    } else if (dir === 'west') {
      // Linke Kante nach rechts gezogen
      if (clientX > panelRight + overPullPx) {
        return { kind: 'realm-switch', targetRealm: 'right-column', label: '◨ Bereichswechsel: Rechte Spalte' };
      }
      if (clientX >= panelRight - cellW * 0.32) {
        return { kind: 'collapse', wall: 'center-right', label: '✨ Nach rechts zum Leuchtstreifen einfalten' };
      }
    } else if (dir === 'south') {
      // Untere Kante nach oben gezogen
      if (clientY < panelTop - overPullPx) {
        return { kind: 'realm-switch', targetRealm: 'full-stage', label: '⬚ Bereichswechsel: Voll im Hauptteil' };
      }
      if (clientY <= panelTop + cellH * 0.32) {
        return { kind: 'collapse', wall: 'center-top', label: '✨ Nach oben zum Leuchtstreifen einfalten' };
      }
    } else if (dir === 'north') {
      // Obere Kante nach unten gezogen
      if (clientY > panelBottom + overPullPx) {
        return {
          kind: 'grid-place',
          rect: { col: 0, row: Math.max(0, dims.rows - 1), colSpan: dims.cols, rowSpan: 1 },
          label: '⬓ Bereichswechsel: Breite untere Schublade',
        };
      }
      if (clientY >= panelBottom - cellH * 0.32) {
        return { kind: 'collapse', wall: 'center-bottom', label: '✨ Nach unten zum Leuchtstreifen einfalten' };
      }
    }

    // 3) Im Fenster / Raster losgelassen -> reguläres Kanten-Verkleinern / -Vergrößern
    const cell = this.punktZuRasterZelle(clientX, clientY, stageRect, dims);
    const rect = defaultOsDesktopGridEngine.resizeEdgeToCell(
      startRect,
      dir,
      cell.col,
      cell.row,
      dims
    );
    return {
      kind: 'grid-place',
      rect,
      label: `⊞ Fenstergröße: ${rect.colSpan}×${rect.rowSpan}`,
    };
  }
}

export const defaultOsFensterZonenPhysik = new OsFensterZonenPhysik();
