import React from 'react';
import type { MatrixelAppKomponentenProps } from '../../core/apps/AppRegistry';
import { NotesTodoBoardModal } from '../../components/NotesTodoBoardModal';

/**
 * Steckdosen-App-Hülle für das Notiz- & To-Do-Board (MatrixelMiniSdk).
 * Läuft isoliert im <AppFrame> am Schreibtisch oder in einer Dock-Spalte.
 */
export const NotesTodoBoardApp: React.FC<MatrixelAppKomponentenProps> = ({ sdk }) => {
  return (
    <NotesTodoBoardModal
      isOpen={true}
      embeddedStage={true}
      onClose={() => sdk.dock.schliessen()}
      onRequestChatSheet={() => sdk.dock.oeffneChat()}
    />
  );
};
