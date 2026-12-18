import React from 'react';
import { translateGlobal } from '../../i18n/LanguageContext';
import {
  DynamischeDockApp,
  defaultOsDockAppRegistry,
} from '../../modules/osDock/OsDockAppRegistry';
import { defaultOsCommandBus } from '../os/commandBus/OsCommandBus';
import {
  ladeLaufzeitAppListe,
  type ServerLaufzeitAppInfo,
} from './LaufzeitAppLoader';
import { LaufzeitDockAppInhalt } from './LaufzeitDockAppInhalt';

let bridgeListenerAktiv = false;

/**
 * Registriert eine User-Space-Laufzeit-App (~/Matrixel/apps/<id>/) sowohl
 * als faltbares 2D-Raster-Grundfenster als auch im OsCommandBus (Strg+K & 0€-Sprache).
 */
export function registriereLaufzeitAppImOs(app: ServerLaufzeitAppInfo, neueInstanz = false): string {
  const dockId = neueInstanz && app.mehrfachInstanz ? `runtime-app:${app.id}:${Date.now().toString(36)}` : `runtime-app:${app.id}`;

  defaultOsDockAppRegistry.register(
    new DynamischeDockApp(
      {
        id: dockId,
        title: app.titel,
        badge: `v${app.version}`,
        icon: app.icon || '🧩',
        defaultZone: 'center-bottom',
        minWidthPx: 360,
        minHeightPx: 240,
      },
      ({ onCloseCompletely }) => (
        <LaufzeitDockAppInhalt app={app} onClose={onCloseCompletely} />
      )
    )
  );

  const cmdId = `app.runtime.${app.id}`;
  defaultOsCommandBus.registriere({
    id: cmdId,
    kategorie: 'apps',
    icon: app.icon || '🧩',
    sicherheit: 'gruen',
    titelKey: cmdId,
    statischerTitel: app.titel,
    sprachMusterDe: [`oeffne ${app.titel}`, `starte ${app.titel}`, app.titel],
    sprachMusterEn: [`open ${app.titel}`, `launch ${app.titel}`, app.titel],
    fuehreAus: () => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('matrixel:open-backdrop-stage', {
            detail: { stage: 'desktop', forceOpen: true },
          })
        );
      }
      defaultOsDockAppRegistry.openApp(dockId);
      return {
        ok: true,
        nachricht: translateGlobal('os.cmd.done.opened', { target: app.titel }),
      };
    },
  });

  return dockId;
}

/**
 * Lädt alle User-Space-Steckdosen-Apps vom Server und hängt sie live ins OS ein.
 */
export async function synchronisiereAlleLaufzeitAppsInsOs(): Promise<ServerLaufzeitAppInfo[]> {
  if (typeof window !== 'undefined' && !bridgeListenerAktiv) {
    bridgeListenerAktiv = true;
    window.addEventListener('matrixel:apps-changed', () => {
      void synchronisiereAlleLaufzeitAppsInsOs();
    });
  }

  const res = await ladeLaufzeitAppListe();
  if (!res.ok || !Array.isArray(res.apps)) return [];

  for (const app of res.apps) {
    registriereLaufzeitAppImOs(app);
  }
  return res.apps;
}
