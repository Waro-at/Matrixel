import type { DesignManifest } from '../designTypes';

export const glassDesign: DesignManifest = {
  id: 'glass',
  schemaVersion: 1,
  icon: '🫧',
  nameKey: 'design.glass.name',
  subtitleKey: 'design.glass.subtitle',
  fallbackName: 'Kristall-Glas',
  fallbackSubtitle: 'Schwebendes Milchglas & Lichtkanten',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};
