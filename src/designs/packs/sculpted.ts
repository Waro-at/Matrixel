import type { DesignManifest } from '../designTypes';

export const sculptedDesign: DesignManifest = {
  id: 'sculpted',
  schemaVersion: 1,
  icon: '💎',
  nameKey: 'design.sculpted.name',
  subtitleKey: 'design.sculpted.subtitle',
  fallbackName: 'Plastisch',
  fallbackSubtitle: '3D-Karten, Rahmen & Kontur',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};
