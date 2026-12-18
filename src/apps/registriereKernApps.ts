import { defaultAppRegistry } from '../core/apps/AppRegistry';
import { NOTES_TODO_BOARD_MANIFEST } from './notesTodoBoard/manifest';
import { NotesTodoBoardApp } from './notesTodoBoard/NotesTodoBoardApp';

/**
 * Zentrale Anmeldestelle für echte Steckdosen-Apps
 * (Kern-Apps & Laufzeit-Apps aus ~/Matrixel/apps/).
 */
export function registriereMatrixelKernApps(): void {
  defaultAppRegistry.registriere({
    manifest: NOTES_TODO_BOARD_MANIFEST,
    komponente: NotesTodoBoardApp,
  });
}
