import React from 'react';
import { AppFrame } from '../../core/apps/AppFrame';
import type {
  OsDockIconId,
  OsDockPanelRenderProps,
  OsDockPanelRenderer,
  OsDockZoneId,
} from './osDockTypes';

export const OPEN_OS_DOCK_APP_EVENT = 'matrixel:osdock-open-app';

export interface MatrixelDockAppConfig {
  id: string;
  title: string;
  badge?: string;
  icon?: string;
  iconId?: OsDockIconId;
  defaultZone?: OsDockZoneId;
  defaultPosRatio?: number;
  minWidthPx?: number;
  minHeightPx?: number;
}

/**
 * Universelle OOP-Grundklasse für ALLE Nicht-Vollbild-Apps in Matrixel OS.
 * Jede abgeleitete App läuft automatisch als rahmenlose, magnetisch andockbare
 * Kapsel (mit Dominoeffekt, Kanten-Stufen & Leuchtstreifen) geschützt durch <AppFrame>.
 */
export abstract class MatrixelDockApp {
  public readonly id: string;
  public readonly title: string;
  public readonly badge?: string;
  public readonly icon?: string;
  public readonly iconId?: OsDockIconId;
  public readonly defaultZone: OsDockZoneId;
  public readonly defaultPosRatio?: number;
  public readonly minWidthPx: number;
  public readonly minHeightPx: number;

  protected constructor(config: MatrixelDockAppConfig) {
    this.id = config.id;
    this.title = config.title;
    this.badge = config.badge;
    this.icon = config.icon;
    this.iconId = config.iconId;
    this.defaultZone = config.defaultZone ?? 'center-bottom';
    this.defaultPosRatio = config.defaultPosRatio;
    this.minWidthPx = config.minWidthPx ?? 360;
    this.minHeightPx = config.minHeightPx ?? 230;
  }

  /** Liefert den eigentlichen App-Inhalt (ohne Windows-Titelbalken). */
  public abstract renderContent(props: OsDockPanelRenderProps): React.ReactNode;

  /** Erzeugt den geschützten Dock-Renderer inkl. Error-Boundary (<AppFrame>). */
  public createRenderer(): OsDockPanelRenderer {
    return (props: OsDockPanelRenderProps) =>
      React.createElement(AppFrame, {
        appId: this.id,
        titel: this.title,
        icon: this.icon || '🧩',
        onClose: props.onCloseCompletely,
        children: this.renderContent(props),
      });
  }
}

/**
 * Konkrete Unterklasse für dynamisch geladene Laufzeit- oder Funktions-Apps
 * (z. B. User-Space-Apps aus dem App-Schrank).
 */
export class DynamischeDockApp extends MatrixelDockApp {
  private readonly renderer: (props: OsDockPanelRenderProps) => React.ReactNode;

  public constructor(
    config: MatrixelDockAppConfig,
    renderer: (props: OsDockPanelRenderProps) => React.ReactNode
  ) {
    super(config);
    this.renderer = renderer;
  }

  public override renderContent(props: OsDockPanelRenderProps): React.ReactNode {
    return this.renderer(props);
  }
}

type RegistryListener = () => void;

/**
 * Zentrale Steckdose für alle andockbaren Nicht-Vollbild-Apps.
 */
export class OsDockAppRegistry {
  private readonly apps = new Map<string, MatrixelDockApp>();
  private readonly listeners = new Set<RegistryListener>();

  public register(app: MatrixelDockApp): void {
    this.apps.set(app.id, app);
    this.notify();
  }

  public unregister(appId: string): void {
    if (this.apps.delete(appId)) {
      this.notify();
    }
  }

  public get(appId: string): MatrixelDockApp | undefined {
    return this.apps.get(appId);
  }

  public getAll(): MatrixelDockApp[] {
    return Array.from(this.apps.values());
  }

  public openApp(appId: string, overrides?: Partial<MatrixelDockAppConfig>): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent(OPEN_OS_DOCK_APP_EVENT, {
        detail: { appId, overrides },
      })
    );
  }

  public subscribe(listener: RegistryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const defaultOsDockAppRegistry = new OsDockAppRegistry();
