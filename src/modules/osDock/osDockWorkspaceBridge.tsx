import React, { useEffect, useMemo } from 'react';
import { useTranslation } from '../../i18n/LanguageContext';
import { DesktopTerminalDrawer } from '../desktop/DesktopTerminalDrawer';
import { useOsDock } from './OsDockContext';
import { OsDockZoneHost } from './OsDockZoneHost';
import type { OsDockPanelRenderer, OsDockZoneId } from './osDockTypes';

export const OPEN_OS_TERMINAL_EVENT = 'matrixel:osdock-open-terminal';

export function dispatchOpenOsTerminal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_OS_TERMINAL_EVENT));
}

export const OsDockEventListener: React.FC = () => {
  const { t } = useTranslation();
  const { openPanel } = useOsDock();

  useEffect(() => {
    const onOpenTerminal = () => {
      openPanel({
        id: 'terminal',
        title: t('desktopTerminal.shortTitle'),
        iconId: 'terminal',
        defaultZone: 'center-bottom',
        minWidthPx: 420,
        minHeightPx: 230,
      });
    };
    window.addEventListener(OPEN_OS_TERMINAL_EVENT, onOpenTerminal);
    return () => window.removeEventListener(OPEN_OS_TERMINAL_EVENT, onOpenTerminal);
  }, [openPanel, t]);

  return null;
};

export interface OsDockStandardZoneProps {
  zone: OsDockZoneId;
  className?: string;
}

export const OsDockStandardZone: React.FC<OsDockStandardZoneProps> = ({ zone, className }) => {
  const renderers = useMemo<Record<string, OsDockPanelRenderer>>(
    () => ({
      terminal: ({ onCollapseToStrip, onCloseCompletely, onUpdateMeta }) => (
        <DesktopTerminalDrawer
          open={true}
          embeddedInDock={true}
          onCollapseToStrip={onCollapseToStrip}
          onClose={onCloseCompletely}
          onBadgeChange={(badge) => onUpdateMeta({ badge })}
        />
      ),
    }),
    []
  );

  return <OsDockZoneHost zone={zone} renderers={renderers} className={className} />;
};