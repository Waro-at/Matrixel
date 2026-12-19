import React from 'react';
import {
  Brain,
  Check,
  Clock,
  Database,
  Eye,
  Image as ImageIcon,
  Pin,
  Sparkles,
  Star,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultKiAuswahlSpeicher } from './KiAuswahlSpeicher';
import type { MxModelEntry } from './ModelRegistry';

export function renderModelTraitIcons(
  entry: MxModelEntry,
  labels?: { image?: string; embedding?: string; vision?: string; thinking?: string }
): React.ReactNode {
  return (
    <span className="inline-flex items-center gap-1 opacity-75 shrink-0">
      {entry.capability === 'image' && (
        <span title={labels?.image || 'Image'} className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <ImageIcon className="w-3 h-3" />
        </span>
      )}
      {entry.capability === 'embedding' && (
        <span title={labels?.embedding || 'Embedding'} className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <Database className="w-3 h-3" />
        </span>
      )}
      {entry.supportsVision && (
        <span title={labels?.vision || 'Vision'} className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <Eye className="w-3 h-3" />
        </span>
      )}
      {entry.supportsThinking && (
        <span title={labels?.thinking || 'Thinking'} className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <Brain className="w-3 h-3" />
        </span>
      )}
    </span>
  );
}

export interface MxModelUnifiedListProps {
  entries: MxModelEntry[];
  isSelected: (entry: MxModelEntry) => boolean;
  isStandard?: (entry: MxModelEntry) => boolean;
  onSelect: (entry: MxModelEntry) => void;
  onToggleStandard?: (entry: MxModelEntry, currentlyStandard: boolean) => void;
  lastUsedKey?: string | null;
  catalogMode?: boolean;
  customModelIdCandidate?: {
    id: string;
    prefixLabel?: string;
    onPickCustom: (customId: string) => void;
  } | null;
  maxHeightStyle?: string;
}

export const MxModelUnifiedList: React.FC<MxModelUnifiedListProps> = ({
  entries,
  isSelected,
  isStandard,
  onSelect,
  onToggleStandard,
  lastUsedKey,
  catalogMode = false,
  customModelIdCandidate,
  maxHeightStyle = 'var(--mx-select-list-max-h, 16.5rem)',
}) => {
  const { t } = useTranslation();

  const renderTraitIcons = (entry: MxModelEntry): React.ReactNode => (
    <span className="inline-flex items-center gap-1 opacity-75 shrink-0">
      {entry.capability === 'image' && (
        <span
          title={t('mxModelSelector.traitImage')}
          className="p-0.5 rounded bg-black/5 dark:bg-white/8"
        >
          <ImageIcon className="w-3 h-3" />
        </span>
      )}
      {entry.capability === 'embedding' && (
        <span
          title={t('mxModelSelector.traitEmbedding')}
          className="p-0.5 rounded bg-black/5 dark:bg-white/8"
        >
          <Database className="w-3 h-3" />
        </span>
      )}
      {entry.supportsVision && (
        <span
          title={t('mxModelSelector.traitVision')}
          className="p-0.5 rounded bg-black/5 dark:bg-white/8"
        >
          <Eye className="w-3 h-3" />
        </span>
      )}
      {entry.supportsThinking && (
        <span
          title={t('mxModelSelector.traitThinking')}
          className="p-0.5 rounded bg-black/5 dark:bg-white/8"
        >
          <Brain className="w-3 h-3" />
        </span>
      )}
    </span>
  );

  const gruppen = defaultKiAuswahlSpeicher.sortiereModelleDreistufig(entries, isStandard);
  const hatObereGruppen = gruppen.standard.length > 0 || gruppen.favoriten.length > 0;

  const renderZeile = (entry: MxModelEntry, istStd: boolean) => {
    const selected = isSelected(entry);
    const istFav = defaultKiAuswahlSpeicher.istFavorit(
      entry.key,
      entry.modelId,
      entry.providerId
    );
    const istZuletzt =
      Boolean(lastUsedKey) &&
      !selected &&
      (entry.key === lastUsedKey || entry.modelId === lastUsedKey);

    return (
      <div
        key={entry.key}
        className={
          'w-full flex items-center justify-between gap-1 rounded-xl transition-colors ' +
          (selected
            ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
            : 'hover:bg-black/5 dark:hover:bg-white/6')
        }
      >
        <button
          type="button"
          onClick={() => onSelect(entry)}
          className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 text-left cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate flex items-center gap-1.5">
              {!istFav && entry.catalogMeta?.isPreset && (
                <Sparkles className="w-3 h-3 shrink-0 text-[var(--lumina-accent-text)]" />
              )}
              <span className="truncate">{entry.displayName}</span>
              {istStd && (
                <span className="shrink-0 rounded-md px-1.5 py-0.2 text-[9.5px] font-extrabold bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text,var(--lumina-accent))] border border-[var(--lumina-accent)]/30">
                  {t('mxModelSelector.badgeStandard')}
                </span>
              )}
              {istZuletzt && (
                <span
                  title={t('mxModelSelector.badgeLastUsed')}
                  className="inline-flex items-center gap-0.5 shrink-0 text-[9.5px] opacity-70"
                >
                  <Clock className="w-2.5 h-2.5" />
                </span>
              )}
            </div>
            <div className="text-[10.5px] opacity-70 truncate flex items-center gap-1.5">
              {catalogMode ? (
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

        <div className="flex items-center gap-0.5 pr-1 shrink-0">
          {onToggleStandard && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleStandard(entry, istStd);
              }}
              className={
                'h-7 w-7 flex items-center justify-center rounded-lg transition-colors cursor-pointer ' +
                (istStd
                  ? 'text-[var(--lumina-accent-text,var(--lumina-accent))] bg-[var(--lumina-accent-soft)]'
                  : 'opacity-35 hover:opacity-100')
              }
              title={
                istStd
                  ? t('mxModelSelector.unpinStandard')
                  : t('mxModelSelector.pinStandard')
              }
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              defaultKiAuswahlSpeicher.schalteFavoritUm(entry);
            }}
            className={
              'h-7 w-7 flex items-center justify-center rounded-lg transition-colors cursor-pointer ' +
              (istFav ? 'text-amber-500 bg-amber-500/12' : 'opacity-40 hover:opacity-100')
            }
            title={
              istFav
                ? t('mxModelSelector.unstarFavorite')
                : t('mxModelSelector.starFavorite')
            }
          >
            <Star className={'w-3.5 h-3.5 ' + (istFav ? 'fill-current' : '')} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="overflow-y-auto space-y-1 pr-0.5" style={{ maxHeight: maxHeightStyle }}>
      {customModelIdCandidate && (
        <button
          type="button"
          onClick={() => customModelIdCandidate.onPickCustom(customModelIdCandidate.id)}
          className="w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-semibold text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6 transition-colors cursor-pointer"
        >
          <span className="truncate">
            {(customModelIdCandidate.prefixLabel || t('mxModelSelector.customIdPrefix')) +
              ' ' +
              customModelIdCandidate.id}
          </span>
        </button>
      )}

      {entries.length === 0 && !customModelIdCandidate ? (
        <div className="px-3 py-4 text-center text-xs opacity-70">
          {t('mxModelSelector.emptyState')}
        </div>
      ) : (
        <>
          {gruppen.standard.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2 pt-1 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--lumina-accent-text,var(--lumina-accent))] opacity-85">
                {t('mxModelSelector.groupStandard')}
              </div>
              {gruppen.standard.map((e) => renderZeile(e, true))}
            </div>
          )}

          {gruppen.favoriten.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                {t('mxModelSelector.groupFavorites')}
              </div>
              {gruppen.favoriten.map((e) => renderZeile(e, false))}
            </div>
          )}

          {gruppen.weitere.length > 0 && (
            <div className="space-y-0.5">
              {hatObereGruppen && (
                <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider opacity-55">
                  {t('mxModelSelector.groupOthers')}
                </div>
              )}
              {gruppen.weitere.map((e) => renderZeile(e, false))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
