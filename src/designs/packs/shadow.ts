import type { DesignManifest } from '../designTypes';

export const shadowDesign: DesignManifest = {
  id: 'shadow',
  schemaVersion: 1,
  icon: '🌓',
  nameKey: 'design.shadow.name',
  subtitleKey: 'design.shadow.subtitle',
  fallbackName: 'Tiefenschatten',
  fallbackSubtitle: 'Starke 3D-Tiefe & Schwebe',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};
