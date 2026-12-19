import { BibliothekarDockApp, dispatchOpenOsBibliothekar } from '../../apps/bibliothekar/BibliothekarDockApp';
import { BrowserDockApp } from '../../apps/browser/BrowserDockApp';
import { DateimanagerDockApp, dispatchOpenOsDateimanager } from '../../apps/dateimanager/DateimanagerDockApp';
import { KalenderDockApp } from '../../apps/kalender/KalenderDockApp';
import { MediaplayerDockApp } from '../../apps/mediaplayer/MediaplayerDockApp';
import { NotepadDockApp } from '../../apps/notepad/NotepadDockApp';
import { NotesTodoDockApp } from '../../apps/notesTodoBoard/NotesTodoDockApp';
import { PapierkorbDockApp } from '../../apps/papierkorb/PapierkorbDockApp';
import { UniversalVorschauDockApp } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { AppSchrankOverlay } from '../../core/apps/AppSchrankOverlay';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../i18n/LanguageContext';
import { DesktopTerminalDrawer } from '../desktop/DesktopTerminalDrawer';
import {
  MatrixelDockApp,
  OPEN_OS_DOCK_APP_EVENT,
  defaultOsDockAppRegistry,
  type MatrixelDockAppConfig,
} from './OsDockAppRegistry';
import { useOsDock } from './OsDockContext';
import { OsDesktopGridHost } from './OsDesktopGridHost';
import { OsDockSideColumnHost } from './OsDockSideColumnStage';
import { OsDockZoneHost } from './OsDockZoneHost';
import type { OsDockPanelRenderProps, OsDockPanelRenderer, OsDockZoneId } from './osDockTypes';

export const OPEN_OS_TERMINAL_EVENT = 'matrixel:osdock-open-terminal';

class TerminalDockApp extends MatrixelDockApp {
  public constructor() {
    super({
      id: 'terminal',
      title: 'Terminal',
      icon: '💻',
      iconId: 'terminal',
      defaultZone: 'center-bottom',
      minWidthPx: 420,
      minHeightPx: 230,
    });
  }

  public override renderContent({
    onCollapseToStrip,
    onCloseCompletely,
    onUpdateMeta,
  }: OsDockPanelRenderProps): React.ReactNode {
    return (
      <DesktopTerminalDrawer
        open={true}
        embeddedInDock={true}
        onCollapseToStrip={onCollapseToStrip}
        onClose={onCloseCompletely}
        onBadgeChange={(badge) => onUpdateMeta({ badge })}
      />
    );
  }
}

class AppSchrankDockApp extends MatrixelDockApp {
  public constructor() {
    super({
      id: 'app-schrank',
      title: 'Apps',
      icon: '🧩',
      defaultZone: 'center-left',
      minWidthPx: 340,
      minHeightPx: 260,
    });
  }

  public override renderContent({ onCloseCompletely }: OsDockPanelRenderProps): React.ReactNode {
    return <AppSchrankOverlay embeddedInDock={true} onClose={onCloseCompletely} />;
  }
}

const CORE_DOCK_APPS: MatrixelDockApp[] = [
  new DateimanagerDockApp(),
  new TerminalDockApp(),
  new AppSchrankDockApp(),
  new KalenderDockApp(),
  new PapierkorbDockApp(),
  new BrowserDockApp(),
  new NotepadDockApp(),
  new UniversalVorschauDockApp(),
  new MediaplayerDockApp(),
  new NotesTodoDockApp(),
  new BibliothekarDockApp(),
];

for (const app of CORE_DOCK_APPS) {
  if (!defaultOsDockAppRegistry.get(app.id)) {
    defaultOsDockAppRegistry.register(app);
  }
}

export { dispatchOpenOsBibliothekar, dispatchOpenOsDateimanager };

export function dispatchOpenOsAppSchrank(): void {
  defaultOsDockAppRegistry.openApp('app-schrank');
}

export function dispatchOpenOsNotesTodo(toggleIfOpen = false): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(OPEN_OS_DOCK_APP_EVENT, {
      detail: { appId: 'notes-todo', toggleIfOpen },
    })
  );
}

export function dispatchOpenOsKalender(): void {
  defaultOsDockAppRegistry.openApp('kalender');
}

export function dispatchOpenOsPapierkorb(): void {
  defaultOsDockAppRegistry.openApp('papierkorb');
}

export function dispatchOpenOsTerminal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_OS_TERMINAL_EVENT));
}

function useRegisteredDockRenderers(): Record<string, OsDockPanelRenderer> {
  const [registryVersion, setRegistryVersion] = useState(0);
  useEffect(() => {
    return defaultOsDockAppRegistry.subscribe(() => {
      setRegistryVersion((v) => v + 1);
    });
  }, []);
  return useMemo<Record<string, OsDockPanelRenderer>>(() => {
    const map: Record<string, OsDockPanelRenderer> = {};
    for (const app of defaultOsDockAppRegistry.getAll()) {
      map[app.id] = app.createRenderer();
    }
    return map;
  }, [registryVersion]);
}

export const OsDockEventListener: React.FC = () => {
  const { t } = useTranslation();
  const { openPanel, getSavedPanelRealm } = useOsDock();

  useEffect(() => {
    const ensureStageVisibleForRealm = (appId: string, fallbackRealm?: MatrixelDockAppConfig['defaultRealm']) => {
      const realm = getSavedPanelRealm(appId, fallbackRealm ?? 'grid');
      // Liegt das Fenster im Schreibtisch-Raster oder Vollbühne, zeigen wir die Schreibtisch-Bühne
      // (bei Seitenspalten left-column/right-column bleibt der Chat auf 100 % ungestört daneben!).
      if ((realm === 'grid' || realm === 'full-stage') && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('matrixel:open-backdrop-stage', {
            detail: {
              stage: 'desktop',
              forceOpen: true,
              collapseChat: realm === 'full-stage',
            },
          })
        );
      }
    };

    const onOpenTerminal = () => {
      ensureStageVisibleForRealm('terminal', 'grid');
      openPanel({
        id: 'terminal',
        title: t('desktopTerminal.shortTitle'),
        icon: '💻',
        iconId: 'terminal',
        defaultZone: 'center-bottom',
        minWidthPx: 420,
        minHeightPx: 230,
      });
    };

    const onOpenDockApp = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          appId?: string;
          overrides?: Partial<MatrixelDockAppConfig>;
          toggleIfOpen?: boolean;
        }>
      ).detail;
      const appId = detail?.appId;
      if (!appId) return;
      const app = defaultOsDockAppRegistry.get(appId);
      if (!app) return;
      const ov = detail?.overrides;
      const fallbackRealm = ov?.defaultRealm ?? app.defaultRealm;
      ensureStageVisibleForRealm(app.id, fallbackRealm);
      openPanel({
        id: app.id,
        title: ov?.title ?? app.title,
        badge: ov?.badge ?? app.badge,
        icon: ov?.icon ?? app.icon,
        iconId: ov?.iconId ?? app.iconId,
        defaultZone: ov?.defaultZone ?? app.defaultZone,
        defaultRealm: fallbackRealm,
        defaultPosRatio: ov?.defaultPosRatio ?? app.defaultPosRatio,
        minWidthPx: ov?.minWidthPx ?? app.minWidthPx,
        minHeightPx: ov?.minHeightPx ?? app.minHeightPx,
        toggleIfOpen: Boolean(detail?.toggleIfOpen),
      });
    };

    window.addEventListener(OPEN_OS_TERMINAL_EVENT, onOpenTerminal);
    window.addEventListener(OPEN_OS_DOCK_APP_EVENT, onOpenDockApp);
    return () => {
      window.removeEventListener(OPEN_OS_TERMINAL_EVENT, onOpenTerminal);
      window.removeEventListener(OPEN_OS_DOCK_APP_EVENT, onOpenDockApp);
    };
  }, [getSavedPanelRealm, openPanel, t]);

  return null;
};

export interface OsDockStandardZoneProps {
  zone: OsDockZoneId;
  className?: string;
}

export const OsDockStandardZone: React.FC<OsDockStandardZoneProps> = ({ zone, className }) => {
  const renderers = useRegisteredDockRenderers();
  return <OsDockZoneHost zone={zone} renderers={renderers} className={className} />;
};

export const OsDesktopGridStage: React.FC = () => {
  const renderers = useRegisteredDockRenderers();
  return <OsDesktopGridHost renderers={renderers} />;
};

export const OsDockSideColumn: React.FC<{ side: 'left' | 'right' }> = ({ side }) => {
  const renderers = useRegisteredDockRenderers();
  return <OsDockSideColumnHost side={side} renderers={renderers} />;
};
