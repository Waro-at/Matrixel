import type React from 'react';
import { useCallback, useEffect } from 'react';
import { leinwandZeichenEngine } from './LeinwandZeichenEngine';
import { skizzenBildEngine, type AuswahlRechteck } from './SkizzenBildUndAusschnittEngine';
import type { HintergrundBildLayout, PapierStimmungId, Punkt, ZeichenElement } from './SkizzenModelle';

export interface UseSkizzenTastaturParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  elements: ZeichenElement[];
  setElements: React.Dispatch<React.SetStateAction<ZeichenElement[]>>;
  setRedoStack: React.Dispatch<React.SetStateAction<ZeichenElement[][]>>;
  selectedElId: string | null;
  setSelectedElId: React.Dispatch<React.SetStateAction<string | null>>;
  cropRect: AuswahlRechteck | null;
  setCropRect: React.Dispatch<React.SetStateAction<AuswahlRechteck | null>>;
  bgImage: HTMLImageElement | null;
  bgLayout: HintergrundBildLayout | null;
  paperMood: PapierStimmungId;
  panOffset: Punkt;
  setSpacePressed: React.Dispatch<React.SetStateAction<boolean>>;
  setIsToolbarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  setToolToSelect: () => void;
}

export function useSkizzenTastaturUndAusschnitt(params: UseSkizzenTastaturParams) {
  const {
    containerRef,
    elements,
    setElements,
    setRedoStack,
    selectedElId,
    setSelectedElId,
    cropRect,
    setCropRect,
    bgImage,
    bgLayout,
    paperMood,
    panOffset,
    setSpacePressed,
    setIsToolbarCollapsed,
    setToolToSelect,
  } = params;

  const loescheMarkiertesElement = useCallback(() => {
    if (!selectedElId) return;
    setElements((prev) => {
      const target = prev.find((e) => e.id === selectedElId);
      if (target) setRedoStack((r) => [[target], ...r]);
      return prev.filter((e) => e.id !== selectedElId);
    });
    setSelectedElId(null);
  }, [selectedElId, setElements, setRedoStack, setSelectedElId]);

  const dupliziereMarkiertesElement = useCallback(() => {
    if (!selectedElId) return;
    const el = elements.find((e) => e.id === selectedElId);
    if (!el) return;
    const copyId = `${el.id}-dup-${Date.now()}`;
    setElements((prev) => [
      ...prev,
      { ...el, id: copyId, points: el.points.map((p) => ({ x: p.x + 24, y: p.y + 24 })) },
    ]);
    setSelectedElId(copyId);
    setToolToSelect();
  }, [selectedElId, elements, setElements, setSelectedElId, setToolToSelect]);

  const fuehreAusschnittAktionAus = useCallback(
    (ausschneiden: boolean) => {
      if (!cropRect || cropRect.width < 8 || cropRect.height < 8) return;
      const box = containerRef.current?.getBoundingClientRect();
      const cleanCanvas = document.createElement('canvas');
      leinwandZeichenEngine.zeichneSzene({
        canvas: cleanCanvas,
        width: Math.max(1, Math.round(box?.width || 1200)),
        height: Math.max(1, Math.round(box?.height || 800)),
        elements,
        activeDraft: null,
        bgImage,
        bgLayout,
        paperMood,
        paperPattern: 'blank',
        panOffset,
        hidePattern: true,
      });
      const ausgestanzt = skizzenBildEngine.stanzeAusschnittAlsBildElement(
        cleanCanvas,
        cropRect,
        panOffset,
        ausschneiden ? 18 : 26
      );
      if (!ausgestanzt) return;
      const zusatz: ZeichenElement[] = [];
      if (ausschneiden) {
        zusatz.push({
          id: `erase-rect-${Date.now()}`,
          tool: 'fillRect',
          color: '#FFFFFF',
          width: 1,
          points: [
            { x: Math.round(cropRect.x), y: Math.round(cropRect.y) },
            { x: Math.round(cropRect.x + cropRect.width), y: Math.round(cropRect.y + cropRect.height) },
          ],
        });
      }
      zusatz.push(ausgestanzt);
      setElements((prev) => [...prev, ...zusatz]);
      setRedoStack([]);
      setCropRect(null);
      setSelectedElId(ausgestanzt.id);
      setToolToSelect();
    },
    [containerRef, cropRect, elements, bgImage, bgLayout, paperMood, panOffset, setElements, setRedoStack, setCropRect, setSelectedElId, setToolToSelect]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') setSpacePressed(true);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && cropRect) {
        e.preventDefault();
        fuehreAusschnittAktionAus(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && cropRect) {
        e.preventDefault();
        fuehreAusschnittAktionAus(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectedElId) {
        e.preventDefault();
        dupliziereMarkiertesElement();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElId) {
        e.preventDefault();
        loescheMarkiertesElement();
        return;
      }
      if (e.key === 'Escape') {
        if (cropRect) setCropRect(null);
        if (selectedElId) setSelectedElId(null);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        setIsToolbarCollapsed((prev) => {
          const next = !prev;
          window.dispatchEvent(new CustomEvent('matrixel:toggle-top-header', { detail: { collapsed: next } }));
          window.dispatchEvent(new CustomEvent('matrixel:whiteboard-zen-mode', { detail: { active: next } }));
          return next;
        });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [selectedElId, cropRect, loescheMarkiertesElement, dupliziereMarkiertesElement, fuehreAusschnittAktionAus, setCropRect, setSelectedElId, setSpacePressed, setIsToolbarCollapsed]);

  return { loescheMarkiertesElement, dupliziereMarkiertesElement, fuehreAusschnittAktionAus };
}
