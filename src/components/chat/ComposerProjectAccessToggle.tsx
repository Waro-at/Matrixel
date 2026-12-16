import React, { useEffect, useState } from 'react';
import { Folder } from 'lucide-react';
import {
  isProjectInspectorEnabled,
  setProjectInspectorEnabled,
} from '../../utils/projectInspectorTool';

export interface ComposerProjectAccessToggleProps {
  getSwitchClass: (active: boolean) => string;
}

export const ComposerProjectAccessToggle: React.FC<ComposerProjectAccessToggleProps> = ({
  getSwitchClass,
}) => {
  const [enabled, setEnabled] = useState<boolean>(() => isProjectInspectorEnabled());

  useEffect(() => {
    const sync = () => setEnabled(isProjectInspectorEnabled());
    window.addEventListener('matrixel:project-inspector-changed', sync);
    return () => window.removeEventListener('matrixel:project-inspector-changed', sync);
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        const next = !enabled;
        setProjectInspectorEnabled(next);
        setEnabled(next);
      }}
      className={getSwitchClass(enabled) + ' justify-center min-w-[40px]'}
      title={
        enabled
          ? '📁 Projekt-Lesezugriff für Chat-KI: EIN (max. 4 Runden · __REPO_MAP__.md + echte Projektdateien für alle Provider)'
          : '📁 Projekt-Lesezugriff für Chat-KI: AUS (0 Extra-Tokens für Alltags-Chats)'
      }
      aria-label="Projekt-Lesezugriff für Chat-KI umschalten"
      aria-pressed={enabled}
    >
      <Folder className="w-4 h-4 shrink-0" />
    </button>
  );
};
