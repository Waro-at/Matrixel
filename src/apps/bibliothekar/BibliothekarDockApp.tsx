import React from 'react';
import {
  MatrixelDockApp,
  defaultOsDockAppRegistry,
} from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';
import { HausBibliothekarView } from './HausBibliothekarView';

export class BibliothekarDockApp extends MatrixelDockApp {
  public constructor() {
    super({
      id: 'bibliothekar',
      title: 'Haus-Bibliothekar',
      icon: '📚',
      defaultZone: 'center-right',
      minWidthPx: 360,
      minHeightPx: 280,
    });
  }

  public override renderContent(props: OsDockPanelRenderProps): React.ReactNode {
    return <HausBibliothekarView dockProps={props} />;
  }
}

export function dispatchOpenOsBibliothekar(): void {
  defaultOsDockAppRegistry.openApp('bibliothekar');
}
