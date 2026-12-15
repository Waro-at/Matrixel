import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Search, Trash2, X } from 'lucide-react';
import type { EaselReferenceCard } from './easelTypes';

export interface EaselReferenceFilmstripProps {
  cards: EaselReferenceCard[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onDeleteCard: (id: string) => void;
}

const ROLE_BADGES: Record<EaselReferenceCard['roleKind'], { icon: string; label: string }> = {
  character: { icon: '👤', label: 'Figur' },
  object: { icon: '📦', label: 'Objekt' },
  style: { icon: '🎨', label: 'Stil' },
  structure: { icon: '📐', label: 'Skizze' },
};

export const EaselReferenceFilmstrip: React.FC<EaselReferenceFilmstripProps> = ({
  cards,
  selectedIds,
  onToggleSelect,
  onDeleteCard,
}) => {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | EaselReferenceCard['roleKind']>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredCards = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return cards.filter((c) => {
      if (roleFilter !== 'all' && c.roleKind !== roleFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.traitsPrompt && c.traitsPrompt.toLowerCase().includes(q))
      );
    });
  }, [cards, filterText, roleFilter]);

  const updateScrollArrows = useCallback(() => {
    const el = stripRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollArrows();
    const el = stripRef.current;
    if (!el) return;
    const onResize = () => updateScrollArrows();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [filteredCards.length, updateScrollArrows]);

  const scrollByStep = (dir: -1 | 1) => {
    const el = stripRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 210, behavior: 'smooth' });
    window.setTimeout(updateScrollArrows, 260);
  };

  if (cards.length === 0) return null;

  return (
    <div className="space-y-1.5">
      {cards.length >= 5 && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="mx-input-wrap relative flex-1 min-w-[130px] flex items-center px-2 py-1">
            <Search className="w-3 h-3 text-[var(--lumina-text-muted)] shrink-0 mr-1.5 pointer-events-none" />
            <input
              type="text"
              data-mx-bare-input="true"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Sammelbild suchen…"
              className="w-full text-[11px] bg-transparent border-0 shadow-none outline-none focus:outline-none"
            />
            {filterText && (
              <button
                type="button"
                data-mx-ghost="true"
                onClick={() => setFilterText('')}
                className="mx-icon-ghost p-0.5 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                title="Suche leeren"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="mx-segment inline-flex items-center gap-0.5 p-0.5">
            {(
              [
                { id: 'all', label: 'Alle' },
                { id: 'character', label: '👤' },
                { id: 'style', label: '🎨' },
                { id: 'object', label: '📦' },
                { id: 'structure', label: '📐' },
              ] as const
            ).map((rf) => (
              <button
                key={rf.id}
                type="button"
                data-active={roleFilter === rf.id ? 'true' : undefined}
                onClick={() => setRoleFilter(rf.id)}
                className="mx-btn px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer"
              >
                {rf.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mx-card relative overflow-hidden px-1.5 py-1">
        {/* Dezente Filmrollen-Perforation oben */}
        <div className="mx-filmstrip-sprocket mb-1" aria-hidden="true" />

        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollByStep(-1)}
            className="mx-btn absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-6 h-6 flex items-center justify-center p-0 shadow-md cursor-pointer"
            title="Filmband nach links blättern"
            aria-label="Nach links blättern"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}

        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollByStep(1)}
            className="mx-btn absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-6 h-6 flex items-center justify-center p-0 shadow-md cursor-pointer"
            title="Filmband nach rechts blättern"
            aria-label="Nach rechts blättern"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}

        {filteredCards.length === 0 ? (
          <div className="py-3 text-center text-[11px] text-[var(--lumina-text-muted)]">
            Kein Sammelbild passend zum Filter gefunden.
          </div>
        ) : (
          <div
            ref={stripRef}
            onScroll={updateScrollArrows}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
                updateScrollArrows();
              }
            }}
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x' }}
            className="flex items-stretch gap-2 overflow-x-auto no-scrollbar py-0.5 px-0.5 scroll-smooth"
          >
            {filteredCards.map((c) => {
              const active = selectedIds.includes(c.id);
              const roleMeta = ROLE_BADGES[c.roleKind] || ROLE_BADGES.character;
              const isConfirmingDelete = confirmDeleteId === c.id;

              return (
                <div
                  key={c.id}
                  data-active={active ? 'true' : undefined}
                  className="mx-choice group relative w-[92px] sm:w-[98px] shrink-0 p-1.5 flex flex-col items-stretch transition-all select-none"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (isConfirmingDelete) return;
                      onToggleSelect(c.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (!isConfirmingDelete) onToggleSelect(c.id);
                      }
                    }}
                    title={`${roleMeta.icon} ${c.name}${c.traitsPrompt ? ` — ${c.traitsPrompt}` : ''}`}
                    className="relative w-full aspect-square overflow-hidden rounded-lg bg-black/8 dark:bg-white/8 cursor-pointer"
                  >
                    {c.previewUrl ? (
                      <img
                        src={c.previewUrl}
                        alt={c.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-center p-1">
                        <span className="text-xl leading-none">{roleMeta.icon}</span>
                        <span className="text-[9px] font-semibold opacity-70">{roleMeta.label}</span>
                      </div>
                    )}

                    {/* Rollen-Mini-Abzeichen links unten im Bild */}
                    <span className="absolute left-1 bottom-1 px-1 py-0.5 rounded bg-black/60 text-white text-[9px] leading-none font-medium pointer-events-none">
                      {roleMeta.icon}
                    </span>

                    {/* Auswahl-Häkchen rechts oben */}
                    <span
                      className={`absolute right-1 top-1 w-4 h-4 rounded-full flex items-center justify-center transition-all pointer-events-none ${
                        active
                          ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#ffffff)] shadow-sm scale-100'
                          : 'bg-black/40 text-white/75 opacity-70 group-hover:opacity-100'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>

                    {/* Geschützter Lösch-Knopf links oben (mit Rückfrage-Schutz) */}
                    {!isConfirmingDelete && (
                      <button
                        type="button"
                        data-mx-ghost="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(c.id);
                        }}
                        className="mx-icon-ghost absolute left-1 top-1 w-5 h-5 rounded flex items-center justify-center bg-black/50 text-white/85 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-rose-300 transition-opacity cursor-pointer"
                        title={`„${c.name}“ löschen…`}
                        aria-label={`„${c.name}“ löschen`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}

                    {isConfirmingDelete && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute inset-0 bg-black/80 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1 p-1 text-center z-10"
                      >
                        <span className="text-[9.5px] font-bold text-white leading-tight">
                          Löschen?
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(null);
                              onDeleteCard(c.id);
                            }}
                            className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9.5px] font-bold cursor-pointer"
                          >
                            Ja
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(null);
                            }}
                            className="px-1.5 py-0.5 rounded bg-white/20 text-white text-[9.5px] font-semibold cursor-pointer"
                          >
                            Nein
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Zentriertes zweizeiliges Namensschildchen unter dem Sammelbild */}
                  <button
                    type="button"
                    data-mx-ghost="true"
                    onClick={() => onToggleSelect(c.id)}
                    className={`mx-icon-ghost mt-1 w-full text-center text-[10.5px] leading-tight line-clamp-2 min-h-[26px] flex items-center justify-center px-0.5 cursor-pointer ${
                      active ? 'font-bold text-[var(--lumina-accent-text)]' : 'font-medium'
                    }`}
                    title={c.name}
                  >
                    {c.name}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Dezente Filmrollen-Perforation unten */}
        <div className="mx-filmstrip-sprocket mt-1" aria-hidden="true" />
      </div>
    </div>
  );
};