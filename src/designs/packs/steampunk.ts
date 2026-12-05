import type { DesignManifest } from '../designTypes';

export const steampunkDesign: DesignManifest = {
  id: 'steampunk',
  schemaVersion: 1,
  icon: '⚙️',
  nameKey: 'design.steampunk.name',
  subtitleKey: 'design.steampunk.subtitle',
  fallbackName: 'Steampunk',
  fallbackSubtitle: 'Messing, Kupfer & Pergament',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};
