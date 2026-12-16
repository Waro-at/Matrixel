import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Brain, Check, Cloud, Cpu, Database, Eye, Globe, Home, Image as ImageIcon, Sparkles, Star } from 'lucide-react';
import { modelRegistry, type MxModelCapability, type MxModelEntry, type MxModelSource } from './ModelRegistry';
import { MxPortalPopover } from '../ui/MxPortalPopover';
import { MxInput } from '../ui/MxInput';
import { MxPillButton } from '../ui/MxPillButton';

export interface MxModelCatalogAdapter {
  entries: MxModelEntry[];
  buttonSubtitle?: string;
  leadingIcon?: React.ReactNode;
  searchPlaceholder?: string;
  searchActionSlot?: React.ReactNode;
  curatedFilterLabels?: { curated: string; allPrefix?: string };
  allowCustomModelId?: boolean;
  customModelIdPrefix?: string;
  onOpenChange?: (open: boolean) => void;
}

export interface MxModelSelectorProps {
  value: string;
  onChange: (nextValue: string) => void;
  autoOptionLabel?: string;
  autoOptionValue?: string;
  sourceFilter?: 'all' | MxModelSource;
  capability?: 'all' | Extract<MxModelCapability, 'text' | 'image'>;
  includeEmbeddings?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  buttonLabelOverride?: string;
  hebammeSpot?: string;
  onManageModels?: () => void;
  footerSlot?: React.ReactNode;
  catalogAdapter?: MxModelCatalogAdapter;
}

function renderTraitIcons(entry: MxModelEntry): React.ReactNode {
  return (
    <span className="inline-flex items-center gap-1 opacity-75 shrink-0">
      {entry.capability === 'image' && (
        <span title="Bild-Generierung" className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <ImageIcon className="w-3 h-3" />
        </span>
      )}
      {entry.capability === 'embedding' && (
        <span title="Such- & Vektor-Index (Embedding)" className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <Database className="w-3 h-3" />
        </span>
      )}
      {entry.supportsVision && (
        <span title="Bilderkennung (Vision)" className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <Eye className="w-3 h-3" />
        </span>
      )}
      {entry.supportsThinking && (
        <span title="Tiefes Nachdenken (Reasoning)" className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <Brain className="w-3 h-3" />
        </span>
      )}
    </span>
  );
}

export const MxModelSelector: React.FC<MxModelSelectorProps> = ({
  value,
  onChange,
  autoOptionLabel,
  autoOptionValue = '',
  sourceFilter = 'all',
  capability = 'text',
  includeEmbeddings = false,
  compact = true,
  fullWidth = false,
  buttonLabelOverride,
  hebammeSpot,
  onManageModels,
  footerSlot,
  catalogAdapter,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [tab, setTab] = useState<'all' | 'local' | 'cloud'>(
    sourceFilter === 'local' ? 'local' : sourceFilter === 'cloud' ? 'cloud' : 'all'
  );
  const [, setRegistryTick] = useState(0);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const setOpenState = (next: boolean) => {
    setIsOpen(next);
    catalogAdapter?.onOpenChange?.(next);
  };

  useEffect(() => {
    return modelRegistry.subscribe(() => setRegistryTick((n) => n + 1));
  }, []);

  const effectiveSource = sourceFilter !== 'all' ? sourceFilter : tab;

  const allCustom = catalogAdapter?.entries ?? [];
  const curatedSubset = useMemo(
    () => (catalogAdapter ? allCustom.filter((e) => e.catalogMeta?.isCurated) : []),
    [catalogAdapter, allCustom]
  );
  const effectiveCurated = curatedSubset.length > 0 ? curatedSubset : allCustom;
  const hasCuratedSplit = Boolean(catalogAdapter?.curatedFilterLabels) && allCustom.length > effectiveCurated.length;

  const entries = useMemo(() => {
    if (catalogAdapter) {
      const needle = search.trim().toLowerCase();
      if (needle) {
        return allCustom.filter((e) => {
          const hay = `${e.displayName} ${e.providerLabel} ${e.modelId} ${e.key}`.toLowerCase();
          return hay.includes(needle);
        });
      }
      return hasCuratedSplit && !showAllCatalog ? effectiveCurated : allCustom;
    }
    return modelRegistry.query({
      source: effectiveSource,
      capability,
      includeEmbeddings,
      search,
    });
  }, [
    catalogAdapter,
    allCustom,
    hasCuratedSplit,
    showAllCatalog,
    effectiveCurated,
    effectiveSource,
    capability,
    includeEmbeddings,
    search,
    modelRegistry.getVersion(),
  ]);

  const activeEntry =
    catalogAdapter?.entries.find((e) => e.key === value || e.modelId === value) ??
    modelRegistry.resolveEntry(value);
  const isAutoSelected = !value || value === autoOptionValue || (autoOptionValue === 'auto' && value === 'auto');

  const displayTitle =
    buttonLabelOverride ||
    (isAutoSelected
      ? autoOptionLabel || 'Automatisch'
      : activeEntry
      ? fullWidth
        ? `${activeEntry.providerLabel} · ${activeEntry.displayName}`
        : activeEntry.displayName
      : value);

  const trimmedSearch = search.trim();
  const canUseCustomModelId =
    Boolean(catalogAdapter?.allowCustomModelId) &&
    trimmedSearch.length >= 3 &&
    !/\s/.test(trimmedSearch) &&
    !allCustom.some((e) => e.key === trimmedSearch || e.modelId === trimmedSearch);

  const searchInputNode = (
    <MxInput
      value={search}
      onChange={setSearch}
      withSearchIcon
      clearable
      placeholder={catalogAdapter?.searchPlaceholder || 'Modell oder Anbieter suchen…'}
      className={catalogAdapter?.searchActionSlot ? 'flex-1 min-w-0' : ''}
    />
  );

  return (
    <div className={fullWidth ? 'w-full min-w-0 flex-1' : 'inline-flex'}>
      <MxPillButton
        buttonRef={btnRef}
        compact={compact}
        fullWidth={fullWidth}
        active={isOpen}
        hebammeSpot={hebammeSpot}
        title={displayTitle}
        subtitle={catalogAdapter?.buttonSubtitle}
        trailingBadge={activeEntry ? renderTraitIcons(activeEntry) : undefined}
        leadingIcon={
          catalogAdapter?.leadingIcon ??
          (isAutoSelected ? (
            <Sparkles className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
          ) : activeEntry?.source === 'local' ? (
            <Home className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
          ) : activeEntry?.source === 'cloud' ? (
            <Cloud className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
          ) : (
            <Cpu className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
          ))
        }
        onClick={() => setOpenState(!isOpen)}
      />

      <MxPortalPopover
        isOpen={isOpen}
        onClose={() => setOpenState(false)}
        anchorRef={btnRef}
        width="auto"
      >
        <div
          className="space-y-2 flex flex-col min-h-0"
          style={{ minWidth: 'min(var(--mx-model-popover-width, 21.5rem), calc(100vw - 28px))' }}
        >
          {catalogAdapter?.searchActionSlot ? (
            <div className="flex items-center gap-1.5">
              {searchInputNode}
              {catalogAdapter.searchActionSlot}
            </div>
          ) : (
            searchInputNode
          )}

          {sourceFilter === 'all' && !catalogAdapter && (
            <div
              className="grid grid-cols-3 gap-1 p-1 rounded-xl border"
              style={{
                backgroundColor: 'var(--mx-surface-bg, var(--mx-card-bg))',
                borderColor: 'var(--mx-card-border)',
              }}
            >
              {(
                [
                  ['all', 'Alle'],
                  ['local', '🏠 Lokal'],
                  ['cloud', '☁️ Cloud'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    tab === k
                      ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          {hasCuratedSplit && !trimmedSearch && catalogAdapter?.curatedFilterLabels && (
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
              style={{
                backgroundColor: 'var(--mx-surface-bg, var(--mx-card-bg))',
                borderColor: 'var(--mx-card-border)',
              }}
            >
              <button
                type="button"
                onClick={() => setShowAllCatalog(false)}
                className={`py-1 px-2 rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center justify-center gap-1 ${
                  !showAllCatalog
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                <Star className="w-3 h-3 shrink-0 text-amber-500" />
                <span className="truncate">{catalogAdapter.curatedFilterLabels.curated}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAllCatalog(true)}
                className={`py-1 px-2 rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center justify-center gap-1 ${
                  showAllCatalog
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {`${catalogAdapter.curatedFilterLabels.allPrefix || 'Alle'} (${catalogAdapter.entries.length})`}
                </span>
              </button>
            </div>
          )}

          {autoOptionLabel && (
            <button
              type="button"
              onClick={() => {
                onChange(autoOptionValue);
                setOpenState(false);
              }}
              className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs transition-colors ${
                isAutoSelected
                  ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] font-semibold'
                  : 'hover:bg-black/5 dark:hover:bg-white/6 opacity-90'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
                <span className="truncate">{autoOptionLabel}</span>
              </span>
              {isAutoSelected && <Check className="w-4 h-4 shrink-0" />}
            </button>
          )}

          <div
            className="overflow-y-auto space-y-1 pr-0.5"
            style={{ maxHeight: 'var(--mx-select-list-max-h, 16rem)' }}
          >
            {canUseCustomModelId && (
              <button
                type="button"
                onClick={() => {
                  onChange(trimmedSearch);
                  setOpenState(false);
                  setSearch('');
                }}
                className="w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-semibold text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
              >
                <span className="truncate">
                  {`${catalogAdapter?.customModelIdPrefix || 'Eigene Modell-ID nutzen:'} ${trimmedSearch}`}
                </span>
              </button>
            )}

            {entries.length === 0 && !canUseCustomModelId ? (
              <div className="px-3 py-4 text-center text-xs opacity-70">
                Keine passenden Modelle freigeschaltet.
              </div>
            ) : (
              entries.map((entry) => {
                const selected =
                  !isAutoSelected &&
                  (value === entry.key || value === entry.modelId || value === `gemini-cloud::${entry.key}`);
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => {
                      onChange(entry.key);
                      setOpenState(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left transition-colors ${
                      selected
                        ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                        : 'hover:bg-black/5 dark:hover:bg-white/6'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate flex items-center gap-1">
                        {entry.catalogMeta?.isCurated && (
                          <Star className="w-3 h-3 shrink-0 text-amber-500 fill-current" />
                        )}
                        {!entry.catalogMeta?.isCurated && entry.catalogMeta?.isPreset && (
                          <Sparkles className="w-3 h-3 shrink-0 text-[var(--lumina-accent-text)]" />
                        )}
                        <span className="truncate">{entry.displayName}</span>
                      </div>
                      <div className="text-[10.5px] opacity-70 truncate flex items-center gap-1.5">
                        {catalogAdapter ? (
                          <>
                            <span className="truncate font-mono">{entry.modelId}</span>
                            {entry.catalogMeta?.priceHint && (
                              <span className="shrink-0 font-semibold">{entry.catalogMeta.priceHint}</span>
                            )}
                          </>
                        ) : (
                          <>
                            <span>{entry.source === 'local' ? '🏠' : '☁️'}</span>
                            <span className="truncate">{entry.providerLabel}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {renderTraitIcons(entry)}
                      {selected && <Check className="w-4 h-4 shrink-0" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {footerSlot && (
            <div className="pt-2 border-t" style={{ borderColor: 'var(--mx-card-border)' }}>
              {footerSlot}
            </div>
          )}

          {onManageModels && (
            <div className="pt-1.5 border-t" style={{ borderColor: 'var(--mx-card-border)' }}>
              <button
                type="button"
                onClick={() => {
                  setOpenState(false);
                  onManageModels();
                }}
                className="w-full py-1.5 px-2 rounded-xl flex items-center gap-2 text-xs font-semibold text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6"
              >
                <Cpu className="w-4 h-4" />
                <span>Anbieter & Modelle verwalten…</span>
              </button>
            </div>
          )}
        </div>
      </MxPortalPopover>
    </div>
  );
};
