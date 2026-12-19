import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cloud, Cpu, Globe, Home, Sparkles, Star } from 'lucide-react';
import { isSameDefaultAi, loadDefaultAi } from '../../constants/defaultAi';
import { useTranslation } from '../../i18n/LanguageContext';
import { MxInput } from '../ui/MxInput';
import { MxPillButton } from '../ui/MxPillButton';
import { MxPortalPopover } from '../ui/MxPortalPopover';
import {
  defaultKiAuswahlSpeicher,
  KI_ORT_AUTO_SENTINEL,
  KiAuswahlSpeicher,
} from './KiAuswahlSpeicher';
import {
  modelRegistry,
  type MxModelCapability,
  type MxModelEntry,
  type MxModelSource,
} from './ModelRegistry';
import { MxModelUnifiedList, renderModelTraitIcons } from './MxModelUnifiedList';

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
  /** Eindeutiger Auswahl-Ort für automatisches Orts-Gedächtnis (z. B. 'skizzen-gedankenbuch') */
  slotId?: string;
  /** Speichert jede Wahl automatisch im Orts-Gedächtnis (Standard: aktiv sobald slotId gesetzt) */
  rememberSelection?: boolean;
  /** Stellt beim Mount auf leeren/Auto-Plätzen automatisch die letzte Wahl dieses Ortes wieder her */
  restoreRememberedOnMount?: boolean;
  /** Explizit für diesen Platz festgelegte Standard-KI (steht auf #1; sonst globale Standard-KI) */
  pinnedModelValue?: string;
  useGlobalDefaultPin?: boolean;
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
  slotId,
  rememberSelection,
  restoreRememberedOnMount = false,
  pinnedModelValue,
  useGlobalDefaultPin = true,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [tab, setTab] = useState<'all' | 'local' | 'cloud'>(
    sourceFilter === 'local' ? 'local' : sourceFilter === 'cloud' ? 'cloud' : 'all'
  );
  const [, setRegistryTick] = useState(0);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const restoredOnceRef = useRef(false);

  const sollMerken = rememberSelection ?? Boolean(slotId);

  const setOpenState = (next: boolean) => {
    setIsOpen(next);
    catalogAdapter?.onOpenChange?.(next);
  };

  useEffect(() => {
    const unsubReg = modelRegistry.subscribe(() => setRegistryTick((n) => n + 1));
    const unsubMem = defaultKiAuswahlSpeicher.subscribe(() => setRegistryTick((n) => n + 1));
    return () => {
      unsubReg();
      unsubMem();
    };
  }, []);

  const isAutoSelected =
    !value || value === autoOptionValue || (autoOptionValue === 'auto' && value === 'auto');

  useEffect(() => {
    if (!restoreRememberedOnMount || !slotId || restoredOnceRef.current) return;
    if (!isAutoSelected) {
      restoredOnceRef.current = true;
      return;
    }
    const gemerkt = defaultKiAuswahlSpeicher.gibOrtAuswahl(slotId);
    if (!gemerkt || gemerkt === KI_ORT_AUTO_SENTINEL) {
      restoredOnceRef.current = true;
      return;
    }
    const verfuegbar = catalogAdapter
      ? catalogAdapter.entries.find((e) => e.key === gemerkt || e.modelId === gemerkt)
      : modelRegistry.resolveEntry(gemerkt);
    if (verfuegbar) {
      restoredOnceRef.current = true;
      onChange(verfuegbar.key);
    }
  }, [
    restoreRememberedOnMount,
    slotId,
    isAutoSelected,
    catalogAdapter,
    onChange,
    modelRegistry.getVersion(),
  ]);

  const waehleWert = (nextVal: string) => {
    if (sollMerken && slotId) {
      defaultKiAuswahlSpeicher.merkeOrtAuswahl(slotId, nextVal, autoOptionValue);
    }
    onChange(nextVal);
  };

  const effectiveSource = sourceFilter !== 'all' ? sourceFilter : tab;

  const allCustom = catalogAdapter?.entries ?? [];
  const curatedSubset = useMemo(
    () => (catalogAdapter ? allCustom.filter((e) => e.catalogMeta?.isCurated) : []),
    [catalogAdapter, allCustom]
  );
  const effectiveCurated = curatedSubset.length > 0 ? curatedSubset : allCustom;
  const hasCuratedSplit =
    Boolean(catalogAdapter?.curatedFilterLabels) && allCustom.length > effectiveCurated.length;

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

  const displayTitle =
    buttonLabelOverride ||
    (isAutoSelected
      ? autoOptionLabel || t('mxModelSelector.autoFallback')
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

  const globalDefaultAi = useGlobalDefaultPin ? loadDefaultAi() : null;
  const cleanPinned = KiAuswahlSpeicher.normalisiereKey(pinnedModelValue || '');

  const pruefeIstStandard = (entry: MxModelEntry): boolean => {
    if (cleanPinned) {
      return (
        KiAuswahlSpeicher.normalisiereKey(entry.key) === cleanPinned ||
        entry.modelId === cleanPinned ||
        entry.selectModelId === cleanPinned
      );
    }
    if (globalDefaultAi && capability !== 'image') {
      return isSameDefaultAi(globalDefaultAi, entry.profileId, entry.selectModelId);
    }
    return false;
  };

  const gemerkterOrtKey = slotId ? defaultKiAuswahlSpeicher.gibOrtAuswahl(slotId) : null;

  const searchInputNode = (
    <MxInput
      value={search}
      onChange={setSearch}
      withSearchIcon
      clearable
      placeholder={catalogAdapter?.searchPlaceholder || t('mxModelSelector.searchPlaceholder')}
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
        trailingBadge={activeEntry ? renderModelTraitIcons(activeEntry, {
          image: t('mxModelSelector.traitImage'),
          embedding: t('mxModelSelector.traitEmbedding'),
          vision: t('mxModelSelector.traitVision'),
          thinking: t('mxModelSelector.traitThinking'),
        }) : undefined}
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
                  ['all', t('mxModelSelector.tabAll')],
                  ['local', t('mxModelSelector.tabLocal')],
                  ['cloud', t('mxModelSelector.tabCloud')],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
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
                className={`py-1 px-2 rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center justify-center gap-1 cursor-pointer ${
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
                className={`py-1 px-2 rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center justify-center gap-1 cursor-pointer ${
                  showAllCatalog
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {`${catalogAdapter.curatedFilterLabels.allPrefix || t('mxModelSelector.tabAll')} (${catalogAdapter.entries.length})`}
                </span>
              </button>
            </div>
          )}

          {autoOptionLabel && (
            <button
              type="button"
              onClick={() => {
                waehleWert(autoOptionValue);
                setOpenState(false);
              }}
              className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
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

          <MxModelUnifiedList
            entries={entries}
            isSelected={(entry) =>
              !isAutoSelected &&
              (value === entry.key ||
                value === entry.modelId ||
                value === `gemini-cloud::${entry.key}`)
            }
            isStandard={pruefeIstStandard}
            onSelect={(entry) => {
              waehleWert(entry.key);
              setOpenState(false);
            }}
            lastUsedKey={
              gemerkterOrtKey && gemerkterOrtKey !== KI_ORT_AUTO_SENTINEL ? gemerkterOrtKey : null
            }
            catalogMode={Boolean(catalogAdapter)}
            customModelIdCandidate={
              canUseCustomModelId
                ? {
                    id: trimmedSearch,
                    prefixLabel: catalogAdapter?.customModelIdPrefix,
                    onPickCustom: (id) => {
                      waehleWert(id);
                      setOpenState(false);
                      setSearch('');
                    },
                  }
                : null
            }
          />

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
                className="w-full py-1.5 px-2 rounded-xl flex items-center gap-2 text-xs font-semibold text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
              >
                <Cpu className="w-4 h-4" />
                <span>{t('mxModelSelector.manageModels')}</span>
              </button>
            </div>
          )}
        </div>
      </MxPortalPopover>
    </div>
  );
};
