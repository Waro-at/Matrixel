import React from 'react';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  computePocketCount,
  pocketIndexToRatio,
  ratioToPocketIndex,
  type OsDockPanelRegistration,
  type OsDockZoneDimensions,
  type OsDockZoneId,
} from './osDockTypes';

const ZONE_ORDER: OsDockZoneId[] = [
  'center-bottom',
  'center-top',
  'center-left',
  'center-right',
];

export interface OsDockAnchorMenuProps {
  panel: OsDockPanelRegistration;
  effectiveZone: OsDockZoneId;
  availableZones: Record<OsDockZoneId, boolean>;
  zoneDims: Record<OsDockZoneId, OsDockZoneDimensions>;
  getZoneLabel: (zone: OsDockZoneId) => string;
  onSelectPocket: (zone: OsDockZoneId, posRatio: number) => void;
}

export const OsDockAnchorMenu: React.FC<OsDockAnchorMenuProps> = ({
  panel,
  effectiveZone,
  availableZones,
  zoneDims,
  getZoneLabel,
  onSelectPocket,
}) => {
  const { t } = useTranslation();

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute right-0 top-full mt-1.5 z-50 w-56 rounded-xl bg-slate-950/98 border border-[var(--lumina-accent)]/40 shadow-2xl p-2 space-y-1.5 text-[11px]"
    >
      <div className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {t('osDock.dockMenuHeader')}
      </div>

      {ZONE_ORDER.filter((z) => availableZones[z]).map((z) => {
        const count = computePocketCount(z, zoneDims[z]);
        const isCurrentZone = effectiveZone === z;
        const activeIdx = isCurrentZone ? ratioToPocketIndex(panel.posRatio, count) : -1;

        return (
          <div
            key={z}
            className="rounded-lg bg-white/[0.03] border border-white/6 px-2 py-1.5 space-y-1"
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-300">
              <span>{getZoneLabel(z)}</span>
              <span className="font-mono text-[9px] text-slate-500">1..{count}</span>
            </div>

            <div className="flex items-center gap-1">
              {Array.from({ length: count }, (_, idx) => {
                const isCurrentSlot = isCurrentZone && activeIdx === idx;
                const slotTitle = t('osDock.pocketSlotLabel', {
                  index: idx + 1,
                  total: count,
                });
                return (
                  <button
                    key={idx}
                    type="button"
                    title={`${getZoneLabel(z)} · ${slotTitle}`}
                    onClick={() => onSelectPocket(z, pocketIndexToRatio(idx, count))}
                    className={`flex-1 rounded-md py-1 text-center font-mono text-[10px] font-bold transition-colors cursor-pointer ${
                      isCurrentSlot
                        ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#081018)] shadow-[0_0_10px_var(--lumina-accent)]'
                        : 'bg-white/6 hover:bg-[var(--lumina-accent)]/25 text-slate-200 hover:text-white border border-white/10'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};