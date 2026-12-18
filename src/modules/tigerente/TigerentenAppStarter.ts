import { synchronisiereAlleLaufzeitAppsInsOs } from '../../core/apps/LaufzeitDockBridge';
import { defaultOsCommandBus } from '../../core/os/commandBus/OsCommandBus';
import { defaultOsDockAppRegistry } from '../osDock/OsDockAppRegistry';

/**
 * Zentrale Start-Brücke für die Tigerenten-Herzens-Inseln:
 * Sorgt dafür, dass der Chat-Roller Platz macht, die Laufzeit-Apps synchronisiert sind
 * und die gewünschte App zuverlässig im Vordergrund aufgeht.
 */
export class TigerentenAppStarter {
  private macheSchreibtischFrei(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('matrixel:open-backdrop-stage', {
        detail: { stage: 'desktop', forceOpen: true, collapseChat: true },
      })
    );
  }

  public async oeffneLaufzeitHerzensApp(appId: string): Promise<void> {
    this.macheSchreibtischFrei();
    const dockId = `runtime-app:${appId}`;
    if (!defaultOsDockAppRegistry.get(dockId)) {
      await synchronisiereAlleLaufzeitAppsInsOs();
    }
    window.setTimeout(() => {
      defaultOsDockAppRegistry.openApp(dockId);
    }, 35);
  }

  public async oeffneMeineStimme(): Promise<void> {
    await this.oeffneLaufzeitHerzensApp('tigerenten-stimme');
  }

  public async oeffneGeschichtenApo(): Promise<void> {
    await this.oeffneLaufzeitHerzensApp('geschichten-apo');
  }

  public async oeffneAugenLied(): Promise<void> {
    await this.oeffneLaufzeitHerzensApp('augen-lied');
  }

  public oeffneKinderAtelier(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('mx.skizzenatelier.modus', 'kind');
    } catch {
      // optional
    }
    window.dispatchEvent(
      new CustomEvent('matrixel:open-backdrop-stage', {
        detail: { stage: 'whiteboard', forceOpen: true },
      })
    );
  }

  public async oeffneRuhigesSpiel(): Promise<void> {
    this.macheSchreibtischFrei();
    const snakeApp = defaultOsDockAppRegistry
      .getAll()
      .find((a) => a.id.toLowerCase().includes('snake'));
    if (snakeApp) {
      defaultOsDockAppRegistry.openApp(snakeApp.id);
      return;
    }
    const erg = await defaultOsCommandBus.verarbeiteSprachOderTextBefehl('snake', 'de');
    if (!erg.erkannt && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('matrixel:toggle-glass-snake'));
    }
  }
}

export const defaultTigerentenAppStarter = new TigerentenAppStarter();
