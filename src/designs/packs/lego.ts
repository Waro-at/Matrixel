import type { DesignManifest } from '../designTypes';

export const legoDesign: DesignManifest = {
  id: 'lego',
  schemaVersion: 1,
  icon: '🧱',
  nameKey: 'design.lego.name',
  subtitleKey: 'design.lego.subtitle',
  fallbackName: 'Klemmbaustein',
  fallbackSubtitle: '3D-Noppen & Einrast-Tasten',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};