import { BrowserDockApp } from '../../apps/browser/BrowserDockApp';
import { NotepadDockApp } from '../../apps/notepad/NotepadDockApp';
import { KalenderDockApp } from '../../apps/kalender/KalenderDockApp';
import React, { useEffect, useMemo, useState } from 'react';
import { MediaplayerDockApp } from '../../apps/mediaplayer/MediaplayerDockApp';
import { PapierkorbDockApp } from '../../apps/papierkorb/PapierkorbDockApp';
import { UniversalVorschauDockApp } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { AppSchrankOverlay } from '../../core/apps/AppSchrankOverlay';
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
import { OsDockZoneHost } from './OsDockZoneHost';
import type { OsDockPanelRenderProps, OsDockPanelRenderer, OsDockZoneId } from './osDockTypes';

export const OPEN_OS_TERMINAL_EVENT = 'matrixel:osdock-open-terminal';

class TerminalDockApp extends MatrixelDockApp {
  public constructor() {
    super({
      id: 'terminal',
      title: 'Terminal',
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

if (!defaultOsDockAppRegistry.get('terminal')) {
  defaultOsDockAppRegistry.register(new TerminalDockApp());
}
if (!defaultOsDockAppRegistry.get('app-schrank')) {
  defaultOsDockAppRegistry.register(new AppSchrankDockApp());
}
if (!defaultOsDockAppRegistry.get('kalender')) {
  defaultOsDockAppRegistry.register(new KalenderDockApp());
}
if (!defaultOsDockAppRegistry.get('papierkorb')) {
  defaultOsDockAppRegistry.register(new PapierkorbDockApp());
}
if (!defaultOsDockAppRegistry.get('browser')) {
  defaultOsDockAppRegistry.register(new BrowserDockApp());
}
if (!defaultOsDockAppRegistry.get('notepad')) {
  defaultOsDockAppRegistry.register(new NotepadDockApp());
}
if (!defaultOsDockAppRegistry.get('universal-vorschau')) {
  defaultOsDockAppRegistry.register(new UniversalVorschauDockApp());
}
if (!defaultOsDockAppRegistry.get('mediaplayer')) {
  defaultOsDockAppRegistry.register(new MediaplayerDockApp());
}

export function dispatchOpenOsAppSchrank(): void {
  defaultOsDockAppRegistry.openApp('app-schrank');
}

export function dispatchOpenOsKalender(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("matrixel:open-backdrop-stage", { detail: { stage: "desktop" } })
    );
  }
  defaultOsDockAppRegistry.openApp("kalender");
}

export function dispatchOpenOsPapierkorb(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop' } })
    );
  }
  defaultOsDockAppRegistry.openApp('papierkorb');
}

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

    const onOpenDockApp = (event: Event) => {
      const detail = (event as CustomEvent<{
        appId?: string;
        overrides?: Partial<MatrixelDockAppConfig>;
      }>).detail;
      const appId = detail?.appId;
      if (!appId) return;
      const app = defaultOsDockAppRegistry.get(appId);
      if (!app) return;
      const ov = detail?.overrides;
      openPanel({
        id: app.id,
        title: ov?.title ?? app.title,
        badge: ov?.badge ?? app.badge,
        icon: ov?.icon ?? app.icon,
        iconId: ov?.iconId ?? app.iconId,
        defaultZone: ov?.defaultZone ?? app.defaultZone,
        defaultPosRatio: ov?.defaultPosRatio ?? app.defaultPosRatio,
        minWidthPx: ov?.minWidthPx ?? app.minWidthPx,
        minHeightPx: ov?.minHeightPx ?? app.minHeightPx,
      });
    };

    window.addEventListener(OPEN_OS_TERMINAL_EVENT, onOpenTerminal);
    window.addEventListener(OPEN_OS_DOCK_APP_EVENT, onOpenDockApp);
    return () => {
      window.removeEventListener(OPEN_OS_TERMINAL_EVENT, onOpenTerminal);
      window.removeEventListener(OPEN_OS_DOCK_APP_EVENT, onOpenDockApp);
    };
  }, [openPanel, t]);

  return null;
};

export interface OsDockStandardZoneProps {
  zone: OsDockZoneId;
  className?: string;
}

export const OsDockStandardZone: React.FC<OsDockStandardZoneProps> = ({ zone, className }) => {
  const [registryVersion, setRegistryVersion] = useState(0);

  useEffect(() => {
    return defaultOsDockAppRegistry.subscribe(() => {
      setRegistryVersion((v) => v + 1);
    });
  }, []);

  const renderers = useMemo<Record<string, OsDockPanelRenderer>>(() => {
    const map: Record<string, OsDockPanelRenderer> = {};
    for (const app of defaultOsDockAppRegistry.getAll()) {
      map[app.id] = app.createRenderer();
    }
    return map;
  }, [registryVersion]);

  return <OsDockZoneHost zone={zone} renderers={renderers} className={className} />;
};

export const OsDesktopGridStage: React.FC = () => {
  const [registryVersion, setRegistryVersion] = useState(0);

  useEffect(() => {
    return defaultOsDockAppRegistry.subscribe(() => {
      setRegistryVersion((v) => v + 1);
    });
  }, []);

  const renderers = useMemo<Record<string, OsDockPanelRenderer>>(() => {
    const map: Record<string, OsDockPanelRenderer> = {};
    for (const app of defaultOsDockAppRegistry.getAll()) {
      map[app.id] = app.createRenderer();
    }
    return map;
  }, [registryVersion]);

  return <OsDesktopGridHost renderers={renderers} />;
};
