import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Gamepad2, RotateCcw, Zap, X } from 'lucide-react';
import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import { useTranslation } from '../../i18n/LanguageContext';

export const GLAS_SNAKE_TOGGLE_EVENT = 'matrixel:toggle-glass-snake';

export function dispatchToggleGlasSnake(forceState?: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(GLAS_SNAKE_TOGGLE_EVENT, { detail: { forceState } })
  );
}

interface GridPoint {
  x: number;
  y: number;
}

interface FoodItem extends GridPoint {
  kind: 'apple' | 'star' | 'gem';
  points: number;
}

interface SnakePlayer {
  id: 1 | 2;
  body: GridPoint[];
  dir: GridPoint;
  nextDir: GridPoint;
  score: number;
  colorHead: string;
  colorBody: string;
  glow: string;
  flashTicks: number;
}

const CELL_PX = 22;
const HIGHSCORE_SSD_KEY = 'os.fun.glassSnake.bestScore.v1';

function istEingabeFeldFokussiert(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return el.isContentEditable;
}

export const OsGlasSnakeHeaderButton: React.FC = () => {
  const { t } = useTranslation();
  const [aktiv, setAktiv] = useState(false);

  useEffect(() => {
    const onState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      if (typeof detail?.active === 'boolean') setAktiv(detail.active);
    };
    window.addEventListener('matrixel:glass-snake-state', onState);
    return () => window.removeEventListener('matrixel:glass-snake-state', onState);
  }, []);

  return (
    <button
      type="button"
      onClick={() => dispatchToggleGlasSnake()}
      title={t('os.snake.toggleTooltip')}
      className={`mx-cmp-icon inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-lg transition-all cursor-pointer ${
        aktiv
          ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-400/60 shadow-sm'
          : 'opacity-75 hover:opacity-100 hover:bg-[var(--lumina-accent)]/12'
      }`}
    >
      <Gamepad2 className="w-4 h-4" />
    </button>
  );
};

export const OsGlasSnakeOverlay: React.FC = () => {
  const { t } = useTranslation();
  const [aktiv, setAktiv] = useState(false);
  const [speedLevel, setSpeedLevel] = useState<1 | 2 | 3>(2);
  const [scores, setScores] = useState<{ p1: number; p2: number; best: number }>({
    p1: 0,
    p2: 0,
    best: 0,
  });
  const [typingPaused, setTypingPaused] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridDimRef = useRef<{ cols: number; rows: number }>({ cols: 60, rows: 36 });
  const playersRef = useRef<[SnakePlayer, SnakePlayer] | null>(null);
  const foodsRef = useRef<FoodItem[]>([]);
  const bestRef = useRef<number>(0);

  const erzeugeFutter = useCallback((cols: number, rows: number): FoodItem => {
    const r = Math.random();
    const kind: FoodItem['kind'] = r > 0.88 ? 'gem' : r > 0.62 ? 'star' : 'apple';
    const points = kind === 'gem' ? 5 : kind === 'star' ? 3 : 1;
    return {
      x: Math.max(1, Math.floor(Math.random() * (cols - 2))),
      y: Math.max(2, Math.floor(Math.random() * (rows - 3))),
      kind,
      points,
    };
  }, []);

  const initialisiereSpiel = useCallback(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const h = typeof window !== 'undefined' ? window.innerHeight : 900;
    const cols = Math.max(24, Math.floor(w / CELL_PX));
    const rows = Math.max(16, Math.floor(h / CELL_PX));
    gridDimRef.current = { cols, rows };

    const midY = Math.floor(rows / 2);
    const p1X = Math.max(5, Math.floor(cols * 0.25));
    const p2X = Math.min(cols - 6, Math.floor(cols * 0.75));

    playersRef.current = [
      {
        id: 1,
        body: [
          { x: p1X, y: midY },
          { x: p1X - 1, y: midY },
          { x: p1X - 2, y: midY },
          { x: p1X - 3, y: midY },
        ],
        dir: { x: 1, y: 0 },
        nextDir: { x: 1, y: 0 },
        score: 0,
        colorHead: '#34d399',
        colorBody: 'rgba(16, 185, 129, 0.78)',
        glow: 'rgba(52, 211, 153, 0.85)',
        flashTicks: 0,
      },
      {
        id: 2,
        body: [
          { x: p2X, y: midY },
          { x: p2X + 1, y: midY },
          { x: p2X + 2, y: midY },
          { x: p2X + 3, y: midY },
        ],
        dir: { x: -1, y: 0 },
        nextDir: { x: -1, y: 0 },
        score: 0,
        colorHead: '#fb7185',
        colorBody: 'rgba(244, 63, 94, 0.78)',
        glow: 'rgba(251, 113, 133, 0.85)',
        flashTicks: 0,
      },
    ];

    foodsRef.current = Array.from({ length: 5 }, () => erzeugeFutter(cols, rows));
    setScores({ p1: 0, p2: 0, best: bestRef.current });
  }, [erzeugeFutter]);

  useEffect(() => {
    void defaultOsZustandsClient.hydriereSchluessel('shared', HIGHSCORE_SSD_KEY);
    const geladen = defaultOsZustandsClient.leseSynchron<number>('shared', HIGHSCORE_SSD_KEY);
    if (geladen && typeof geladen.data === 'number') {
      bestRef.current = geladen.data;
    }
  }, []);

  useEffect(() => {
    const onToggle = (ev: Event) => {
      const force = (ev as CustomEvent<{ forceState?: boolean }>).detail?.forceState;
      setAktiv((prev) => {
        const next = typeof force === 'boolean' ? force : !prev;
        if (next) initialisiereSpiel();
        window.dispatchEvent(
          new CustomEvent('matrixel:glass-snake-state', { detail: { active: next } })
        );
        return next;
      });
    };
    window.addEventListener(GLAS_SNAKE_TOGGLE_EVENT, onToggle);
    return () => window.removeEventListener(GLAS_SNAKE_TOGGLE_EVENT, onToggle);
  }, [initialisiereSpiel]);

  useEffect(() => {
    if (!aktiv) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !istEingabeFeldFokussiert()) {
        e.preventDefault();
        dispatchToggleGlasSnake(false);
        return;
      }
      if (istEingabeFeldFokussiert()) return;
      const pair = playersRef.current;
      if (!pair) return;

      const [p1, p2] = pair;
      const k = e.key.toLowerCase();

      // Spieler 1: W A S D
      if (k === 'w' && p1.dir.y !== 1) {
        p1.nextDir = { x: 0, y: -1 };
        e.preventDefault();
      } else if (k === 's' && p1.dir.y !== -1) {
        p1.nextDir = { x: 0, y: 1 };
        e.preventDefault();
      } else if (k === 'a' && p1.dir.x !== 1) {
        p1.nextDir = { x: -1, y: 0 };
        e.preventDefault();
      } else if (k === 'd' && p1.dir.x !== -1) {
        p1.nextDir = { x: 1, y: 0 };
        e.preventDefault();
      }

      // Spieler 2: Pfeiltasten
      if (e.key === 'ArrowUp' && p2.dir.y !== 1) {
        p2.nextDir = { x: 0, y: -1 };
        e.preventDefault();
      } else if (e.key === 'ArrowDown' && p2.dir.y !== -1) {
        p2.nextDir = { x: 0, y: 1 };
        e.preventDefault();
      } else if (e.key === 'ArrowLeft' && p2.dir.x !== 1) {
        p2.nextDir = { x: -1, y: 0 };
        e.preventDefault();
      } else if (e.key === 'ArrowRight' && p2.dir.x !== -1) {
        p2.nextDir = { x: 1, y: 0 };
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [aktiv]);

  useEffect(() => {
    if (!aktiv) return;

    const passeCanvasAn = () => {
      const cvs = canvasRef.current;
      if (!cvs) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      cvs.width = w;
      cvs.height = h;
      gridDimRef.current = {
        cols: Math.max(24, Math.floor(w / CELL_PX)),
        rows: Math.max(16, Math.floor(h / CELL_PX)),
      };
    };

    passeCanvasAn();
    window.addEventListener('resize', passeCanvasAn);

    const tickMs = speedLevel === 3 ? 68 : speedLevel === 2 ? 95 : 130;

    const zeichne = () => {
      const cvs = canvasRef.current;
      const pair = playersRef.current;
      if (!cvs || !pair) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, cvs.width, cvs.height);

      // Leuchtendes Futter auf der Glasscheibe
      for (const f of foodsRef.current) {
        const cx = f.x * CELL_PX + CELL_PX / 2;
        const cy = f.y * CELL_PX + CELL_PX / 2;
        ctx.save();
        ctx.shadowBlur = 14;
        ctx.shadowColor =
          f.kind === 'gem' ? '#38bdf8' : f.kind === 'star' ? '#fbbf24' : '#f43f5e';
        ctx.font = `${CELL_PX - 3}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(f.kind === 'gem' ? '💎' : f.kind === 'star' ? '⭐' : '🍎', cx, cy);
        ctx.restore();
      }

      // Beide Schlangen zeichnen
      for (const p of pair) {
        if (p.flashTicks > 0 && p.flashTicks % 2 === 1) continue;
        p.body.forEach((seg, idx) => {
          const x = seg.x * CELL_PX + 2;
          const y = seg.y * CELL_PX + 2;
          const sz = CELL_PX - 4;
          ctx.save();
          ctx.fillStyle = idx === 0 ? p.colorHead : p.colorBody;
          ctx.shadowBlur = idx === 0 ? 16 : 6;
          ctx.shadowColor = p.glow;
          ctx.beginPath();
          ctx.roundRect(x, y, sz, sz, idx === 0 ? 7 : 5);
          ctx.fill();

          if (idx === 0) {
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.arc(x + sz * 0.35, y + sz * 0.35, 2.1, 0, Math.PI * 2);
            ctx.arc(x + sz * 0.68, y + sz * 0.35, 2.1, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        });
      }
    };

    const schritt = () => {
      const fokus = istEingabeFeldFokussiert();
      setTypingPaused(fokus);
      if (fokus) {
        zeichne();
        return;
      }

      const pair = playersRef.current;
      if (!pair) return;
      const { cols, rows } = gridDimRef.current;

      for (const p of pair) {
        if (p.flashTicks > 0) p.flashTicks -= 1;
        p.dir = p.nextDir;
        const head = p.body[0];
        const nextHead: GridPoint = {
          x: (head.x + p.dir.x + cols) % cols,
          y: (head.y + p.dir.y + rows) % rows,
        };

        const foodIdx = foodsRef.current.findIndex(
          (f) => f.x === nextHead.x && f.y === nextHead.y
        );

        p.body.unshift(nextHead);
        if (foodIdx >= 0) {
          const gegessen = foodsRef.current[foodIdx];
          p.score += gegessen.points;
          foodsRef.current[foodIdx] = erzeugeFutter(cols, rows);
        } else {
          p.body.pop();
        }
      }

      // Sanfter Wohnzimmer-Zusammenstoss: niemand stirbt hart, man kuerzt sich auf 4 Glieder & blinkt!
      const [p1, p2] = pair;
      const kollidiert = (head: GridPoint, rest: GridPoint[]) =>
        rest.some((s) => s.x === head.x && s.y === head.y);

      const p1Crash =
        kollidiert(p1.body[0], p1.body.slice(1)) || kollidiert(p1.body[0], p2.body.slice(1));
      const p2Crash =
        kollidiert(p2.body[0], p2.body.slice(1)) || kollidiert(p2.body[0], p1.body.slice(1));
      const kopfAnKopf = p1.body[0].x === p2.body[0].x && p1.body[0].y === p2.body[0].y;

      if (p1Crash || kopfAnKopf) {
        p1.body = p1.body.slice(0, 4);
        p1.score = Math.max(0, p1.score - 2);
        p1.flashTicks = 6;
      }
      if (p2Crash || kopfAnKopf) {
        p2.body = p2.body.slice(0, 4);
        p2.score = Math.max(0, p2.score - 2);
        p2.flashTicks = 6;
      }

      const maxNow = Math.max(p1.score, p2.score);
      if (maxNow > bestRef.current) {
        bestRef.current = maxNow;
        defaultOsZustandsClient.schreibe('shared', HIGHSCORE_SSD_KEY, maxNow);
      }

      setScores({ p1: p1.score, p2: p2.score, best: bestRef.current });
      zeichne();
    };

    const timer = window.setInterval(schritt, tickMs);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', passeCanvasAn);
    };
  }, [aktiv, erzeugeFutter, speedLevel]);

  if (!aktiv) return null;

  return (
    <div className="fixed inset-0 z-[120] pointer-events-none select-none overflow-hidden">
      {/* 100 % klickdurchlaessige Vollbild-Glasscheibe */}
      <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" />

      {/* Kompakte schwebende Wohnzimmer-Spielstand-Pille oben mittig */}
      <div className="pointer-events-auto fixed top-2 left-1/2 -translate-x-1/2 flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border border-emerald-400/40 bg-slate-950/80 backdrop-blur-md text-white shadow-xl text-xs">
        <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
          🐍 {t('os.snake.p1Label')}: {scores.p1}
        </span>
        <span className="opacity-35">|</span>
        <span className="inline-flex items-center gap-1 font-bold text-rose-400">
          🐍 {t('os.snake.p2Label')}: {scores.p2}
        </span>
        <span className="opacity-35">|</span>
        <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
          🏆 {t('os.snake.bestLabel')}: {scores.best}
        </span>

        {typingPaused && (
          <span className="px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-200 text-[10px] font-semibold">
            ⌨️ {t('os.snake.typingPaused')}
          </span>
        )}

        <button
          type="button"
          onClick={() => setSpeedLevel((s) => (s === 3 ? 1 : ((s + 1) as 1 | 2 | 3)))}
          title={t('os.snake.speedBtn')}
          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-[11px] cursor-pointer"
        >
          <Zap className="w-3 h-3 text-amber-300" />
          <span>{speedLevel}x</span>
        </button>

        <button
          type="button"
          onClick={initialisiereSpiel}
          title={t('os.snake.resetBtn')}
          className="p-1 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={() => dispatchToggleGlasSnake(false)}
          title={t('os.snake.closeBtn')}
          className="p-1 rounded-full bg-rose-500/25 hover:bg-rose-500/45 text-rose-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Dezenter Glas-Hinweis ganz unten */}
      <div className="pointer-events-none fixed bottom-1.5 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-slate-950/60 backdrop-blur-sm text-[10px] text-white/75">
        {t('os.snake.hintBar')}
      </div>
    </div>
  );
};
