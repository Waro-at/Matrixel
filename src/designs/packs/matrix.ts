import type { DesignManifest } from '../designTypes';

export const matrixDesign: DesignManifest = {
  id: 'matrix',
  schemaVersion: 1,
  icon: '🕶️',
  nameKey: 'design.matrix.name',
  subtitleKey: 'design.matrix.subtitle',
  fallbackName: 'Matrix-Code',
  fallbackSubtitle: 'Tiefes Obsidian-Glas & Smaragd-Phosphor',
  capabilities: ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'],
};