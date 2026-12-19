import React from 'react';
import { AppFrame } from '../../core/apps/AppFrame';
import {
  defaultOsFensterKiKontextSammler,
  type IOsFensterKiKontext,
} from './OsFensterKiKontext';
import type {
  OsDockIconId,
  OsDockPanelRenderProps,
  OsDockPanelRenderer,
  OsDockRealmId,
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
  defaultRealm?: OsDockRealmId;
  defaultPosRatio?: number;
  minWidthPx?: number;
  minHeightPx?: number;
}

/**
 * Universelle OOP-Grundklasse für ALLE zieh- & andockbaren Apps in Matrixel OS.
 * Vererbt an jede App automatisch:
 * 1) Error-Boundary (<AppFrame>)
 * 2) 3-Stufen-Ziehphysik (Raster -> Einfalten -> Bereichswechsel in Spalten / Vollbühne)
 * 3) Ziehen aufs 💬 Chat-Icon inkl. 🔒 KI-Schloss-Prüfung (gibKiKontext).
 */
export abstract class MatrixelDockApp {
  public readonly id: string;
  public readonly title: string;
  public readonly badge?: string;
  public readonly icon?: string;
  public readonly iconId?: OsDockIconId;
  public readonly defaultZone: OsDockZoneId;
  public readonly defaultRealm: OsDockRealmId;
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
    this.defaultRealm = config.defaultRealm ?? 'grid';
    this.defaultPosRatio = config.defaultPosRatio;
    this.minWidthPx = config.minWidthPx ?? 360;
    this.minHeightPx = config.minHeightPx ?? 230;
  }

  /** Liefert den eigentlichen App-Inhalt (ohne Windows-Titelbalken). */
  public abstract renderContent(props: OsDockPanelRenderProps): React.ReactNode;

  /**
   * OOP-Fabrikmethode für echte Multi-Instanz-Fenster:
   * Überschreibt eine Unterklasse diese Methode, blendet OsDockSnapFrame automatisch
   * den ➕-Knopf („Neue Fenster-Instanz öffnen“) in der Fensterkapsel ein.
   */
  public erzeugeNeueInstanz?(neueInstanzId: string): MatrixelDockApp;

  /**
   * Polymorphe OOP-Methode für das Ziehen des Fensters aufs 💬 Chat-Icon.
   * Kann von Spezial-Apps (z. B. Notizen & To-Do) überschrieben werden und nutzt
   * standardmäßig den universellen DOM-Sammler mit 🔒 KI-Schloss-Wächter.
   */
  public gibKiKontext(domRoot?: HTMLElement | null): IOsFensterKiKontext {
    return defaultOsFensterKiKontextSammler.sammleAusDom({
      appId: this.id,
      titel: this.title,
      icon: this.icon,
      domRoot,
    });
  }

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
  private readonly baseConfig: MatrixelDockAppConfig;
  private readonly renderer: (props: OsDockPanelRenderProps) => React.ReactNode;

  public constructor(
    config: MatrixelDockAppConfig,
    renderer: (props: OsDockPanelRenderProps) => React.ReactNode
  ) {
    super(config);
    this.baseConfig = config;
    this.renderer = renderer;
  }

  public override renderContent(props: OsDockPanelRenderProps): React.ReactNode {
    return this.renderer(props);
  }

  public override erzeugeNeueInstanz(neueInstanzId: string): MatrixelDockApp {
    return new DynamischeDockApp(
      {
        ...this.baseConfig,
        id: neueInstanzId,
        defaultRealm: 'grid',
      },
      this.renderer
    );
  }
}

type RegistryListener = () => void;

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

  public kannNeueInstanzSpawnen(appId: string): boolean {
    const app = this.apps.get(appId);
    return Boolean(app && typeof app.erzeugeNeueInstanz === 'function');
  }

  public spawneNeueInstanz(appId: string): string | null {
    const quellApp = this.apps.get(appId);
    if (!quellApp || typeof quellApp.erzeugeNeueInstanz !== 'function') return null;
    const basisId = appId.includes('::') ? appId.split('::')[0] : appId;
    const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const neueId = `${basisId}::${suffix}`;
    const instanz = quellApp.erzeugeNeueInstanz(neueId);
    this.register(instanz);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop' } })
      );
    }
    this.openApp(instanz.id, { defaultRealm: 'grid' });
    return instanz.id;
  }

  public openApp(appId: string, overrides?: Partial<MatrixelDockAppConfig>): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent(OPEN_OS_DOCK_APP_EVENT, {
        detail: { appId, overrides },
      })
    );
  }

  /** Sammelt den aktuellen KI-Kontext einer App und übergibt ihn direkt an den Chat. */
  public sendeFensterAnChat(appId: string, fallbackTitle?: string, fallbackIcon?: string): void {
    const app = this.apps.get(appId);
    const domRoot = defaultOsFensterKiKontextSammler.findePanelDomElement(appId);
    const kontext = app
      ? app.gibKiKontext(domRoot)
      : defaultOsFensterKiKontextSammler.sammleAusDom({
          appId,
          titel: fallbackTitle || appId,
          icon: fallbackIcon,
          domRoot,
        });
    defaultOsFensterKiKontextSammler.uebergibAnChat(kontext);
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
