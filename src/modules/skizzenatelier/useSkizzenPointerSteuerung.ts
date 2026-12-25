import type React from 'react';
import { useRef, useState } from 'react';
import type { Punkt, SkizzenModusId, SkizzenWerkzeug, StrichStaerke, ZeichenElement } from './SkizzenModelle';
import { leinwandZeichenEngine } from './LeinwandZeichenEngine';
import { skizzenBildEngine, type AuswahlRechteck, type GriffRichtung } from './SkizzenBildUndAusschnittEngine';
import type { TextEditorState } from './SkizzenAtelierOverlays';

export interface UseSkizzenPointerParams {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  elements: ZeichenElement[];
  setElements: React.Dispatch<React.SetStateAction<ZeichenElement[]>>;
  setRedoStack: React.Dispatch<React.SetStateAction<ZeichenElement[][]>>;
  activeDraft: ZeichenElement | null;
  setActiveDraft: React.Dispatch<React.SetStateAction<ZeichenElement | null>>;
  selectedElId: string | null;
  setSelectedElId: React.Dispatch<React.SetStateAction<string | null>>;
  cropRect: AuswahlRechteck | null;
  setCropRect: React.Dispatch<React.SetStateAction<AuswahlRechteck | null>>;
  panOffset: Punkt;
  setPanOffset: React.Dispatch<React.SetStateAction<Punkt>>;
  spacePressed: boolean;
  modus: SkizzenModusId;
  magnetSnap: boolean;
  tool: SkizzenWerkzeug;
  color: string;
  strokeWidth: StrichStaerke;
  activeStamp: string;
  wheelPos: Punkt | null;
  setWheelPos: React.Dispatch<React.SetStateAction<Punkt | null>>;
  openColorWheelAt: (clientX: number, clientY: number) => void;
  textEditor: TextEditorState | null;
  setTextEditor: React.Dispatch<React.SetStateAction<TextEditorState | null>>;
  textDraft: string;
  setTextDraft: React.Dispatch<React.SetStateAction<string>>;
  commitTextEditor: () => void;
  openTextEditorForElement: (el: ZeichenElement) => void;
}

export function useSkizzenPointerSteuerung(params: UseSkizzenPointerParams) {
  const {
    canvasRef,
    containerRef,
    elements,
    setElements,
    setRedoStack,
    activeDraft,
    setActiveDraft,
    selectedElId,
    setSelectedElId,
    setCropRect,
    panOffset,
    setPanOffset,
    spacePressed,
    modus,
    magnetSnap,
    tool,
    color,
    strokeWidth,
    activeStamp,
    wheelPos,
    setWheelPos,
    openColorWheelAt,
    textEditor,
    setTextEditor,
    textDraft,
    setTextDraft,
    commitTextEditor,
    openTextEditorForElement,
  } = params;

  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const movingElRef = useRef<{ index: number; startPt: Punkt; origPoints: Punkt[]; moved: boolean } | null>(null);
  const resizingElRef = useRef<{ index: number; startPt: Punkt; origBox: AuswahlRechteck; dir: GriffRichtung } | null>(null);
  const cropDragStartRef = useRef<Punkt | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const holdSnapTimerRef = useRef<number | null>(null);

  const [hoverSelectable, setHoverSelectable] = useState(false);
  const [hoverResizeCursor, setHoverResizeCursor] = useState<string | null>(null);

  const snapIfMagnet = (p: Punkt): Punkt => {
    if (modus === 'technik' && magnetSnap && tool !== 'pen' && tool !== 'eraser' && tool !== 'crop') {
      return { x: Math.round(p.x / 24) * 24, y: Math.round(p.y / 24) * 24 };
    }
    return p;
  };

  const getWorldPoint = (clientX: number, clientY: number, allowSnap = false): Punkt => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const raw = !rect
      ? { x: clientX, y: clientY }
      : { x: clientX - rect.left - panOffset.x, y: clientY - rect.top - panOffset.y };
    return allowSnap ? snapIfMagnet(raw) : raw;
  };

  const clearTimers = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (holdSnapTimerRef.current !== null) {
      window.clearTimeout(holdSnapTimerRef.current);
      holdSnapTimerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (wheelPos) { setWheelPos(null); return; }
    if (e.button === 2 || e.buttons === 2 || e.buttons === 32) {
      e.preventDefault();
      openColorWheelAt(e.clientX, e.clientY);
      return;
    }
    if (spacePressed || e.button === 1) {
      e.currentTarget.setPointerCapture(e.pointerId);
      panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: panOffset.x, origY: panOffset.y };
      return;
    }

    const rawPt = getWorldPoint(e.clientX, e.clientY, false);

    if (selectedElId) {
      const selIdx = elements.findIndex((el) => el.id === selectedElId);
      if (selIdx !== -1) {
        const griff = skizzenBildEngine.findeGetroffenenGriff(elements[selIdx], rawPt, 13);
        if (griff) {
          e.currentTarget.setPointerCapture(e.pointerId);
          resizingElRef.current = {
            index: selIdx,
            startPt: rawPt,
            origBox: skizzenBildEngine.berechneBildBox(elements[selIdx]),
            dir: griff.dir,
          };
          return;
        }
      }
    }

    if (tool === 'crop') {
      e.currentTarget.setPointerCapture(e.pointerId);
      cropDragStartRef.current = rawPt;
      setCropRect({ x: rawPt.x, y: rawPt.y, width: 0, height: 0 });
      setSelectedElId(null);
      return;
    }

    const ctx = canvasRef.current?.getContext('2d') || null;
    const darfAlleStricheGreifen = tool === 'select' || e.altKey;
    const hitIdx = leinwandZeichenEngine.findeGetroffenesElement(elements, rawPt, ctx, !darfAlleStricheGreifen);

    if (hitIdx !== -1 && (darfAlleStricheGreifen || tool === 'text' || tool === 'card' || tool === 'stamp')) {
      const hitEl = elements[hitIdx];
      setSelectedElId(hitEl.id);
      e.currentTarget.setPointerCapture(e.pointerId);
      movingElRef.current = {
        index: hitIdx,
        startPt: rawPt,
        origPoints: hitEl.points.map((p) => ({ ...p })),
        moved: false,
      };
      return;
    }

    setSelectedElId(null);
    if (tool === 'select') {
      e.currentTarget.setPointerCapture(e.pointerId);
      panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: panOffset.x, origY: panOffset.y };
      return;
    }

    const pt = getWorldPoint(e.clientX, e.clientY, true);
    if (tool === 'stamp') {
      setElements((prev) => [
        ...prev,
        {
          id: `st-${Date.now()}`,
          tool: 'stamp',
          color,
          width: strokeWidth,
          fontSize: modus === 'kind' ? 52 : 36,
          points: [pt],
          text: activeStamp,
        },
      ]);
      setRedoStack([]);
      return;
    }

    if (tool === 'text' || tool === 'card') {
      if (textEditor && textDraft.trim()) {
        commitTextEditor();
        return;
      }
      const box = containerRef.current?.getBoundingClientRect();
      if (!box) return;
      setTextEditor({
        x: Math.max(12, Math.min(box.width - 290, e.clientX - box.left)),
        y: Math.max(54, Math.min(box.height - 130, e.clientY - box.top)),
        canvasX: pt.x,
        canvasY: pt.y,
        mode: tool,
      });
      setTextDraft('');
      return;
    }

    if (e.pointerType === 'pen' || e.pointerType === 'touch') {
      const sx = e.clientX;
      const sy = e.clientY;
      clearTimers();
      longPressTimerRef.current = window.setTimeout(() => {
        setActiveDraft(null);
        openColorWheelAt(sx, sy);
      }, 460);
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveDraft({ id: `el-${Date.now()}`, tool, color, width: strokeWidth, points: [pt] });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panDragRef.current) {
      const d = panDragRef.current;
      setPanOffset({ x: d.origX + (e.clientX - d.startX), y: d.origY + (e.clientY - d.startY) });
      return;
    }
    const rawPt = getWorldPoint(e.clientX, e.clientY, false);

    if (resizingElRef.current) {
      const rs = resizingElRef.current;
      const newPts = skizzenBildEngine.berechneSkaliertesRechteck(
        rs.origBox,
        rs.dir,
        rawPt.x - rs.startPt.x,
        rawPt.y - rs.startPt.y,
        e.shiftKey
      );
      setElements((prev) => prev.map((el, idx) => (idx === rs.index ? { ...el, points: newPts } : el)));
      return;
    }

    if (cropDragStartRef.current) {
      setCropRect(skizzenBildEngine.normalisiereRechteck(cropDragStartRef.current, rawPt));
      return;
    }

    if (movingElRef.current) {
      const mv = movingElRef.current;
      const dx = rawPt.x - mv.startPt.x;
      const dy = rawPt.y - mv.startPt.y;
      if (Math.hypot(dx, dy) > 3) mv.moved = true;
      setElements((prev) =>
        prev.map((el, idx) =>
          idx === mv.index ? { ...el, points: mv.origPoints.map((op) => ({ x: op.x + dx, y: op.y + dy })) } : el
        )
      );
      return;
    }

    if (!activeDraft) {
      if (selectedElId) {
        const selEl = elements.find((el) => el.id === selectedElId);
        const griff = selEl ? skizzenBildEngine.findeGetroffenenGriff(selEl, rawPt, 13) : null;
        if (griff) {
          setHoverResizeCursor(griff.cursor);
          return;
        }
      }
      setHoverResizeCursor(null);
      const ctx = canvasRef.current?.getContext('2d') || null;
      setHoverSelectable(leinwandZeichenEngine.findeGetroffenesElement(elements, rawPt, ctx, tool !== 'select') !== -1);
      return;
    }

    let pt = getWorldPoint(e.clientX, e.clientY, true);
    if (e.shiftKey && (activeDraft.tool === 'line' || activeDraft.tool === 'arrow')) {
      pt = skizzenBildEngine.rundeWinkelEinrasten(activeDraft.points[0], pt);
    }

    if (Math.hypot(pt.x - activeDraft.points[0].x, pt.y - activeDraft.points[0].y) > 8 && longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    setActiveDraft((prev) => {
      if (!prev) return null;
      const updated =
        prev.tool === 'pen' || prev.tool === 'eraser'
          ? { ...prev, points: [...prev.points, pt] }
          : { ...prev, points: [prev.points[0], pt] };
      if (updated.tool === 'pen' && updated.points.length > 12) {
        if (holdSnapTimerRef.current !== null) window.clearTimeout(holdSnapTimerRef.current);
        holdSnapTimerRef.current = window.setTimeout(() => {
          setActiveDraft((curr) => (curr && curr.tool === 'pen' ? leinwandZeichenEngine.erkenneGehalteneForm(curr) || curr : curr));
        }, 420);
      }
      return updated;
    });
  };

  const handlePointerUp = () => {
    clearTimers();
    if (panDragRef.current) { panDragRef.current = null; return; }
    if (resizingElRef.current) { resizingElRef.current = null; return; }
    if (cropDragStartRef.current) {
      cropDragStartRef.current = null;
      setCropRect((curr) => (curr && curr.width >= 10 && curr.height >= 10 ? curr : null));
      return;
    }
    if (movingElRef.current) {
      const mv = movingElRef.current;
      movingElRef.current = null;
      const el = elements[mv.index];
      if (!mv.moved && el && (el.tool === 'text' || el.tool === 'card')) openTextEditorForElement(el);
      return;
    }
    if (!activeDraft) return;
    setElements((prev) => [...prev, activeDraft]);
    setRedoStack([]);
    setActiveDraft(null);
  };

  return {
    isPanning: Boolean(panDragRef.current),
    hoverSelectable,
    hoverResizeCursor,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}
