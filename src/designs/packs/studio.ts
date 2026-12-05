import type { DesignManifest } from '../designTypes';

export const studioDesign: DesignManifest = {
  id: 'studio',
  schemaVersion: 1,
  icon: '✨',
  nameKey: 'design.studio.name',
  subtitleKey: 'design.studio.subtitle',
  fallbackName: 'Atelier-Glas Original',
  fallbackSubtitle: 'Durchscheinender Milchglas-Roller & Studio-Weiß',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};
