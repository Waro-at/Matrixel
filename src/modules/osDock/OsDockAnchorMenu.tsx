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
      style={{
        background: 'var(--mx-menu-bg, var(--mx-modal-bg, var(--lumina-surface-elevated)))',
        color: 'var(--mx-card-fg, inherit)',
        border: 'var(--mx-menu-border, 1px solid var(--mx-card-border))',
        borderRadius: 'var(--mx-menu-radius, var(--mx-radius-card, 12px))',
        boxShadow: 'var(--mx-menu-shadow, var(--mx-modal-shadow))',
      }}
      className="absolute right-0 top-full mt-1.5 z-50 w-56 p-2 space-y-1.5 text-[11px]"
    >
      <div className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider opacity-70">
        {t('osDock.dockMenuHeader')}
      </div>

      {ZONE_ORDER.filter((z) => availableZones[z]).map((z) => {
        const count = computePocketCount(z, zoneDims[z]);
        const isCurrentZone = effectiveZone === z;
        const activeIdx = isCurrentZone ? ratioToPocketIndex(panel.posRatio, count) : -1;

        return (
          <div
            key={z}
            style={{
              borderColor: 'var(--mx-card-border, rgba(148,163,184,0.25))',
              borderRadius: 'var(--mx-radius-btn, 8px)',
            }}
            className="bg-black/[0.03] dark:bg-white/[0.04] border px-2 py-1.5 space-y-1"
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold opacity-85">
              <span>{getZoneLabel(z)}</span>
              <span className="font-mono text-[9px] opacity-60">1..{count}</span>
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
                    style={{ borderRadius: 'var(--mx-radius-icon, 6px)' }}
                    className={`flex-1 py-1 text-center font-mono text-[10px] font-bold transition-colors cursor-pointer ${
                      isCurrentSlot
                        ? 'bg-[var(--lumina-accent)] text-[var(--mx-btn-primary-fg,var(--lumina-accent-fg,#ffffff))]'
                        : 'bg-black/6 dark:bg-white/8 hover:bg-[var(--lumina-accent-soft)] border border-black/10 dark:border-white/10'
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
