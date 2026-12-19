import React from 'react';
import { SidebarFileManagerPane } from '../../modules/fileManager/SidebarFileManagerPane';
import {
  MatrixelDockApp,
  defaultOsDockAppRegistry,
} from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';

/**
 * Zentrale, mehrinstanzfähige OOP-Fenster-App für den Matrixel-OS-Dateimanager.
 * Erbt von MatrixelDockApp:
 * - Links / Rechts neben dem Chat anheften (Hit-Buttons!)
 * - ➕ Beliebig viele Dateimanager-Instanzen gleichzeitig öffnen
 * - ◫ Split-View (2-Ordner-Ansicht), Leertaste-QuickLook, Paket-Meister & 🔒 KI-Schloss!
 */
export class DateimanagerDockApp extends MatrixelDockApp {
  private aktuellerOrdner: string;

  public constructor(instanceId = 'dateimanager', initialDir = '') {
    super({
      id: instanceId,
      title: initialDir ? `Dateien · ${initialDir.split('/').pop()}` : 'Dateimanager',
      badge: initialDir ? `/${initialDir}` : undefined,
      icon: '📁',
      defaultZone: 'center-left',
      defaultRealm: 'grid',
      minWidthPx: 420,
      minHeightPx: 300,
    });
    this.aktuellerOrdner = initialDir;
  }

  public override erzeugeNeueInstanz(neueInstanzId: string): MatrixelDockApp {
    return new DateimanagerDockApp(neueInstanzId, this.aktuellerOrdner);
  }

  public override renderContent({ onUpdateMeta }: OsDockPanelRenderProps): React.ReactNode {
    return (
      <SidebarFileManagerPane
        initialRelPath={this.aktuellerOrdner}
        listenGlobalNavEvent={this.id === 'dateimanager'}
        onDirMetaChange={(relDir) => {
          this.aktuellerOrdner = relDir;
          onUpdateMeta({
            title: relDir ? `Dateien · ${relDir.split('/').pop()}` : 'Dateimanager',
            badge: relDir ? `/${relDir}` : undefined,
          });
        }}
        onSpawnWindowAtDir={(relDir) => {
          dispatchOpenOsDateimanager(relDir, true);
        }}
      />
    );
  }
}

/**
 * Öffnet den Matrixel-OS-Dateimanager im aktuellen (oder einem neuen) Dock-Fenster.
 */
export function dispatchOpenOsDateimanager(initialDir = '', forceNewInstance = false): string {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('matrixel:open-backdrop-stage', {
        detail: { stage: 'desktop' },
      })
    );
  }

  if (forceNewInstance || (initialDir && initialDir.trim().length > 0)) {
    const instanceId = `dateimanager::${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`;
    defaultOsDockAppRegistry.register(new DateimanagerDockApp(instanceId, initialDir));
    defaultOsDockAppRegistry.openApp(instanceId, { defaultRealm: 'grid' });
    return instanceId;
  }

  if (!defaultOsDockAppRegistry.get('dateimanager')) {
    defaultOsDockAppRegistry.register(new DateimanagerDockApp('dateimanager', ''));
  }
  defaultOsDockAppRegistry.openApp('dateimanager');
  return 'dateimanager';
}
