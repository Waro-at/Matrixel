import {
  SUPPORTED_LANGUAGES,
  TRANSLATIONS,
  type LanguageCode,
} from './translations';
import type { CloudProviderId, ColorPaletteId } from '../types/chat';
import { de } from './locales/de';
import { en } from './locales/en';
import { fr } from './locales/fr';
import { es } from './locales/es';
import { it } from './locales/it';
import { nl } from './locales/nl';
import { pl } from './locales/pl';
import { pt } from './locales/pt';
import { uk } from './locales/uk';
import { ru } from './locales/ru';
import { tr } from './locales/tr';
import { ja } from './locales/ja';
import { zh } from './locales/zh';

export type ModalTranslationKey = string;
export type ModalTranslationDict = Record<string, string>;

export const modalTranslations: Record<LanguageCode, Record<string, string>> = {
  de,
  en,
  fr,
  es,
  it,
  nl,
  pl,
  pt,
  uk,
  ru,
  tr,
  ja,
  zh,
};

export const MODAL_TRANSLATIONS = modalTranslations;

export function isModalTranslationKey(key: string, lang?: LanguageCode): boolean {
  if (lang && Object.prototype.hasOwnProperty.call(modalTranslations[lang] ?? {}, key)) {
    return true;
  }
  return (
    Object.prototype.hasOwnProperty.call(de, key) ||
    Object.prototype.hasOwnProperty.call(en, key)
  );
}

export function translateModalKey(
  lang: LanguageCode,
  key: string,
  vars?: Record<string, string | number>
): string {
  const raw =
    modalTranslations[lang]?.[key] ??
    modalTranslations.en?.[key] ??
    modalTranslations.de?.[key] ??
    key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_match, token: string) =>
    Object.prototype.hasOwnProperty.call(vars, token) ? String(vars[token]) : `{${token}}`
  );
}

export function getModalT(
  lang: LanguageCode
): (key: string, vars?: Record<string, string | number>) => string {
  return (key: string, vars?: Record<string, string | number>) =>
    translateModalKey(lang, key, vars);
}

const LEGACY_DEFAULT_SYSTEM_PROMPTS: ReadonlySet<string> = new Set<string>([
  'Du bist Matrixel, ein präziser, hilfsbereiter KI-Assistent. Antworte klar, strukturiert und auf Deutsch, sofern der Nutzer keine andere Sprache verwendet.',
  'Du bist Lumina, ein präziser, hilfsbereiter KI-Assistent. Antworte klar, strukturiert und auf Deutsch, sofern der Nutzer keine andere Sprache verwendet.',
]);

export function isDefaultSystemPrompt(prompt: string | null | undefined): boolean {
  if (typeof prompt !== 'string') return false;
  const trimmed = prompt.trim();
  if (!trimmed) return false;
  if (LEGACY_DEFAULT_SYSTEM_PROMPTS.has(trimmed)) return true;
  for (const opt of SUPPORTED_LANGUAGES) {
    const sysPrompt = modalTranslations[opt.code]?.['sys.defaultPrompt']?.trim();
    if (sysPrompt && sysPrompt === trimmed) return true;
    const appPrompt = TRANSLATIONS[opt.code]?.['app.defaultSystemPrompt']?.trim();
    if (appPrompt && appPrompt === trimmed) return true;
  }
  return false;
}

export function getLocalizedDefaultSystemPrompt(lang: LanguageCode): string {
  return (
    modalTranslations[lang]?.['sys.defaultPrompt'] ??
    TRANSLATIONS[lang]?.['app.defaultSystemPrompt'] ??
    modalTranslations.de['sys.defaultPrompt']
  );
}

// --- Lookup Helpers for Palette, Provider & Model Catalog Metadata ---

type TranslateFn = (key: string, vars?: Record<string, string | number>) => string;

const PALETTE_NAME_KEYS: Record<ColorPaletteId, string> = {
  ocean: 'pal.ocean.name',
  aurora: 'pal.aurora.name',
  sunset: 'pal.sunset.name',
  berry: 'pal.berry.name',
  citrus: 'pal.citrus.name',
};

const PALETTE_SUBTITLE_KEYS: Record<ColorPaletteId, string> = {
  ocean: 'pal.ocean.subtitle',
  aurora: 'pal.aurora.subtitle',
  sunset: 'pal.sunset.subtitle',
  berry: 'pal.berry.subtitle',
  citrus: 'pal.citrus.subtitle',
};

export function localizePaletteName(id: ColorPaletteId, t: TranslateFn): string {
  return t(PALETTE_NAME_KEYS[id] ?? 'pal.ocean.name');
}

export function localizePaletteSubtitle(id: ColorPaletteId, t: TranslateFn): string {
  return t(PALETTE_SUBTITLE_KEYS[id] ?? 'pal.ocean.subtitle');
}

const PROVIDER_SUMMARY_KEYS: Record<CloudProviderId, string> = {
  gemini: 'prov.gemini.summary',
  openrouter: 'prov.openrouter.summary',
  anthropic: 'prov.anthropic.summary',
  openai: 'prov.openai.summary',
  mistral: 'prov.mistral.summary',
};

export function localizeProviderSummary(providerId: CloudProviderId, t: TranslateFn): string {
  return t(PROVIDER_SUMMARY_KEYS[providerId] ?? 'prov.gemini.summary');
}

const ROLE_LABEL_MAP: Record<string, string> = {
  Allrounder: 'modelRole.allrounder',
  'Sofort-Antwort': 'modelRole.instant',
  'Coding & Analyse': 'modelRole.codingAnalysis',
  'Komplexe Logik': 'modelRole.complexLogic',
  'Tiefes Denken': 'modelRole.deepThinking',
  'Pro Preview': 'modelRole.proPreview',
  Pro: 'modelRole.pro',
  'Schnell & Stark': 'modelRole.fastStrong',
  'Bild-Studio': 'modelRole.imageStudio',
  '4K Bild-Profi': 'modelRole.image4kPro',
  'Text & Code': 'modelRole.textCode',
  Flaggschiff: 'modelRole.flagship',
  Reasoning: 'modelRole.reasoning',
  'Open-Weight': 'modelRole.openWeight',
  'Profi & Tiefe': 'modelRole.proDepth',
  Schnell: 'modelRole.fast',
  Alltag: 'modelRole.everyday',
  Klassiker: 'modelRole.classic',
  'Logik & Code': 'modelRole.logicCode',
  'EU-Flaggschiff': 'modelRole.euFlagship',
  'Alltag (EU)': 'modelRole.euEveryday',
  'Coding (EU)': 'modelRole.euCoding',
  Cloud: 'modelRole.cloud',
};

export function localizeModelRole(roleLabel: string, t: TranslateFn): string {
  const key = ROLE_LABEL_MAP[roleLabel];
  return key ? t(key) : roleLabel;
}

const CONTEXT_LABEL_MAP: Record<string, string> = {
  '1M Kontext': 'modelCtx.1m',
  '400K Kontext': 'modelCtx.400k',
  '256K Kontext': 'modelCtx.256k',
  '200K Kontext': 'modelCtx.200k',
  '128K Kontext': 'modelCtx.128k',
  '200K–1M': 'modelCtx.200k_1m',
  '1K Bild': 'modelCtx.1kImg',
  '1K–4K Bild': 'modelCtx.1k4kImg',
  Cloud: 'modelCtx.cloud',
};

export function localizeModelContext(contextLabel: string, t: TranslateFn): string {
  const key = CONTEXT_LABEL_MAP[contextLabel];
  return key ? t(key) : contextLabel;
}

const SPEED_LABEL_MAP: Record<string, string> = {
  Schnell: 'modelSpeed.fast',
  'Sehr schnell': 'modelSpeed.veryFast',
  Ausgewogen: 'modelSpeed.balanced',
  Gründlich: 'modelSpeed.thorough',
  Hochwertig: 'modelSpeed.highQuality',
  Flexibel: 'modelSpeed.flexible',
};

export function localizeModelSpeed(speedLabel: string, t: TranslateFn): string {
  const key = SPEED_LABEL_MAP[speedLabel];
  return key ? t(key) : speedLabel;
}

const CAPABILITY_LABEL_MAP: Record<string, string> = {
  Web: 'modelCap.web',
  'PDF & Dateien': 'modelCap.pdfFiles',
  'Bild-Tool': 'modelCap.imageTool',
  'XHigh-Denken': 'modelCap.xhighThinking',
  Architektur: 'modelCap.architecture',
  Reasoning: 'modelCap.reasoning',
  Thinking: 'modelCap.thinking',
  'Text-zu-Bild': 'modelCap.textToImage',
  'Bild-Edit': 'modelCap.imageEdit',
  '4K-Ausgabe': 'modelCap.output4k',
  'Detail-Edit': 'modelCap.detailEdit',
  'Natürlicher Stil': 'modelCap.naturalStyle',
  Coding: 'modelCap.coding',
  Vision: 'modelCap.vision',
  Logik: 'modelCap.logic',
  Code: 'modelCap.code',
  'Schritt-für-Schritt': 'modelCap.stepByStep',
  Mathe: 'modelCap.math',
  'Sehr günstig': 'modelCap.veryCheap',
  Mehrsprachig: 'modelCap.multilingual',
  Günstig: 'modelCap.cheap',
  'Text & Stil': 'modelCap.textStyle',
  'PDF & Vision': 'modelCap.pdfVision',
  'Tiefes Denken': 'modelCap.deepThinking',
  'Kurze Antworten': 'modelCap.shortAnswers',
  Alltag: 'modelCap.everyday',
  Sparsam: 'modelCap.economical',
  Temperatur: 'modelCap.temperature',
  Fehlersuche: 'modelCap.debugging',
  'DSGVO-nah': 'modelCap.gdprFriendly',
  Programmierung: 'modelCap.programming',
  Refactoring: 'modelCap.refactoring',
};

export function localizeModelCapability(capability: string, t: TranslateFn): string {
  const key = CAPABILITY_LABEL_MAP[capability];
  return key ? t(key) : capability;
}

export function localizeModelTagline(
  model: { id: string; tagline: string; providerLabel?: string; provider?: string },
  t: TranslateFn
): string {
  const candidateKey = `modelTag.${model.id}`;
  if (isModalTranslationKey(candidateKey)) {
    return t(candidateKey);
  }
  if (model.tagline.startsWith('Benutzerdefiniertes Modell über ')) {
    const prov =
      model.tagline.slice('Benutzerdefiniertes Modell über '.length).trim() ||
      model.providerLabel ||
      model.provider ||
      'Cloud';
    return t('modal.model.customTagline', { provider: prov });
  }
  return model.tagline;
}

export function localizeUtilityModelNote(id: string, fallbackNote: string, t: TranslateFn): string {
  if (id === 'gemini-3.1-flash-lite') return t('modal.utility.note31Lite');
  if (id === 'gemini-2.5-flash-lite') return t('modal.utility.note25Lite');
  if (id === 'gemini-2.5-flash') return t('modal.utility.note25Flash');
  return fallbackNote;
}
