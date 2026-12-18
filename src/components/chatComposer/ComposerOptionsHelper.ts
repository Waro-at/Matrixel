import type { ComposerTranslateFn } from './ChatComposerTypes';
import { DEEP_WEB_LABELS, LOW_THINKING_LABELS, type ComposerThinkingSelection, type WebSearchDepth } from './ChatComposerTypes';
import type { ThinkingMode } from '../../types/chat';

export interface BuildComposerOptionsParams {
  language: string;
  t: ComposerTranslateFn;
  thinkingMode: ThinkingMode;
  thinkingSelection?: ComposerThinkingSelection;
  webSearchDepth: WebSearchDepth;
}

export class ComposerOptionsBuilder {
  public static build({
  language,
  t,
  thinkingMode,
  thinkingSelection,
  webSearchDepth,
}: BuildComposerOptionsParams) {
  const offWord = t('composer.archiveOffBtn').split(/[:：]/).pop()?.trim() || 'AUS';
  const onWord = t('composer.archiveOnBtn').split(/[:：]/).pop()?.trim() || 'EIN';
  const deepWebWord = DEEP_WEB_LABELS[language] || 'Deep';
  const lowThinkingWord = LOW_THINKING_LABELS[language] || 'Low';

  const effectiveThinkingSelection: ComposerThinkingSelection =
    thinkingSelection ?? (thinkingMode === 'off_min' ? 'off' : thinkingMode);

  const webSearchOptions: Array<{
    id: 'off' | WebSearchDepth;
    enabled: boolean;
    depth: WebSearchDepth;
    shortLabel: string;
    label: string;
    description: string;
  }> = [
    {
      id: 'off',
      enabled: false,
      depth: webSearchDepth,
      shortLabel: offWord,
      label: `${t('composer.webSearchLabel')}: ${offWord}`,
      description: t('composer.ui.noInternetAccessAnswer'),
    },
    {
      id: 'fast',
      enabled: true,
      depth: 'fast',
      shortLabel: t('modelSpeed.fast'),
      label: t('modelSpeed.fast'),
      description: t('composer.ui.quickFactCheckOf'),
    },
    {
      id: 'thorough',
      enabled: true,
      depth: 'thorough',
      shortLabel: t('modelSpeed.thorough'),
      label: t('modelSpeed.thorough'),
      description: t('composer.ui.carefulCrossCheckingAcross'),
    },
    {
      id: 'deep',
      enabled: true,
      depth: 'deep',
      shortLabel: deepWebWord,
      label: deepWebWord,
      description: t('composer.ui.comprehensiveDeepResearchWith'),
    },
  ];

  const thinkingModeOptions: Array<{
    id: ComposerThinkingSelection;
    shortLabel: string;
    label: string;
    description: string;
  }> = [
    {
      id: 'off',
      shortLabel: offWord,
      label: `${t('composer.thinkingLabel')}: ${offWord}`,
      description: t('composer.thinkingOffDesc'),
    },
    {
      id: 'auto',
      shortLabel: t('composer.thinkingShortAuto'),
      label: t('composer.thinkingAuto'),
      description: t('composer.thinkingAutoDesc'),
    },
    {
      id: 'low',
      shortLabel: lowThinkingWord,
      label: lowThinkingWord,
      description: t('composer.ui.briefFastReasoningWith'),
    },
    {
      id: 'medium',
      shortLabel: t('composer.thinkingShortMedium'),
      label: t('composer.thinkingMedium'),
      description: t('composer.thinkingMediumDesc'),
    },
    {
      id: 'high',
      shortLabel: t('composer.thinkingShortHigh'),
      label: t('composer.thinkingHigh'),
      description: t('composer.thinkingHighDesc'),
    },
  ];


  return {
    effectiveThinkingSelection,
    webSearchOptions,
    thinkingModeOptions,
  };
}
}

export const buildComposerOptions = ComposerOptionsBuilder.build;
