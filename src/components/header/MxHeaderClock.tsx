import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

export const MxHeaderClock: React.FC = () => {
  const isAndroidNative =
    (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') ||
    (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent));

  const [now, setNow] = useState<Date>(() => new Date());
  const [showDateInline, setShowDateInline] = useState<boolean>(false);

  useEffect(() => {
    if (isAndroidNative) return;
    const update = () => setNow(new Date());
    const msToNextSecond = 1000 - (Date.now() % 1000);
    let intervalId: number | null = null;
    const timeoutId = window.setTimeout(() => {
      update();
      intervalId = window.setInterval(update, 15000);
    }, msToNextSecond);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [isAndroidNative]);

  if (isAndroidNative) return null;

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const shortWeekday = now
    .toLocaleDateString(undefined, { weekday: 'short' })
    .replace('.', '');
  const shortDayMonth = now.toLocaleDateString(undefined, {
    day: '2-digit',
    month: '2-digit',
  });
  const fullDateStr = now.toLocaleDateString(undefined, {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <button
      type="button"
      onClick={() => setShowDateInline((v) => !v)}
      title={fullDateStr}
      style={{
        color: 'var(--mx-card-fg)',
        borderRadius: 'var(--mx-radius-btn, 10px)',
      }}
      className="shrink-0 inline-flex items-center gap-1.5 px-2 py-1 text-xs font-semibold tracking-tight hover:bg-black/6 dark:hover:bg-white/8 transition-colors select-none cursor-pointer"
    >
      <span className="hidden xl:inline opacity-65 font-medium">
        {shortWeekday} {showDateInline ? `${shortDayMonth} ·` : ''}
      </span>
      {showDateInline && (
        <span className="xl:hidden opacity-65 font-medium text-[11px]">
          {shortDayMonth}
        </span>
      )}
      <span className="font-mono font-bold tabular-nums text-[12.5px]">
        {hh}:{mm}
      </span>
    </button>
  );
};
