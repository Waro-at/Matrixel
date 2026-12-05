import type { DesignManifest } from '../designTypes';

export const minimalDesign: DesignManifest = {
  id: 'minimal',
  schemaVersion: 1,
  icon: '🪶',
  nameKey: 'design.minimal.name',
  subtitleKey: 'design.minimal.subtitle',
  fallbackName: 'Minimalistisch',
  fallbackSubtitle: 'Flach, ruhig & rahmenlos',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};
