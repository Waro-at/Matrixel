import { useRef } from 'react';
import type React from 'react';

interface LongPressPoint {
  x: number;
  y: number;
}

export function useTouchLongPress(
  onLongPress: (point: LongPressPoint, target: EventTarget | null) => void,
  delayMs = 460
) {
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<LongPressPoint | null>(null);
  const firedRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    const el = e.target as HTMLElement | null;
    if (el && el.closest('.prose, [data-selectable-text="true"], p, li, code, pre, td, th')) {
      // Auf echtem Nachrichtentext native Android-Textauswahl (Markieren/Kopieren) zulassen!
      return;
    }
    clearTimer();
    firedRef.current = false;
    const x = e.clientX;
    const y = e.clientY;
    const target = e.target;
    startPosRef.current = { x, y };

    timerRef.current = window.setTimeout(() => {
      firedRef.current = true;
      timerRef.current = null;
      startPosRef.current = null;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      onLongPress({ x, y }, target);
    }, delayMs);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!startPosRef.current || timerRef.current === null) return;
    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;
    if (dx * dx + dy * dy > 100) {
      clearTimer();
    }
  };

  const consumeLongPress = () => {
    if (!firedRef.current) return false;
    firedRef.current = false;
    return true;
  };

  return {
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: clearTimer,
      onPointerCancel: clearTimer,
    },
    consumeLongPress,
  };
}
