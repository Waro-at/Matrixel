import type { DesignManifest } from '../designTypes';

export const paperDesign: DesignManifest = {
  id: 'paper',
  schemaVersion: 1,
  icon: '🖋️',
  nameKey: 'design.paper.name',
  subtitleKey: 'design.paper.subtitle',
  fallbackName: 'Papier & Tinte',
  fallbackSubtitle: 'Klare Linien & Manuskript-Haptik',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};
