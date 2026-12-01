import de from './locales/de.json';
import en from './locales/en.json';
import fr from './locales/fr.json';
import es from './locales/es.json';
import it from './locales/it.json';
import nl from './locales/nl.json';
import pl from './locales/pl.json';
import pt from './locales/pt.json';
import uk from './locales/uk.json';
import ru from './locales/ru.json';
import tr from './locales/tr.json';
import ja from './locales/ja.json';
import zh from './locales/zh.json';

export const LANGUAGE_STORAGE_KEY = 'matrixel_language';
export type LanguageCode = 'de' | 'en' | 'fr' | 'es' | 'it' | 'nl' | 'pl' | 'pt' | 'uk' | 'ru' | 'tr' | 'ja' | 'zh';
export interface LanguageOption { code: LanguageCode; flag: string; label: string; englishName: string; locale: string; }
export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    "code": "de",
    "flag": "🇩🇪",
    "label": "Deutsch",
    "englishName": "German",
    "locale": "de-DE"
  },
  {
    "code": "en",
    "flag": "🇬🇧",
    "label": "English",
    "englishName": "English",
    "locale": "en-US"
  },
  {
    "code": "fr",
    "flag": "🇫🇷",
    "label": "Français",
    "englishName": "French",
    "locale": "fr-FR"
  },
  {
    "code": "es",
    "flag": "🇪🇸",
    "label": "Español",
    "englishName": "Spanish",
    "locale": "es-ES"
  },
  {
    "code": "it",
    "flag": "🇮🇹",
    "label": "Italiano",
    "englishName": "Italian",
    "locale": "it-IT"
  },
  {
    "code": "nl",
    "flag": "🇳🇱",
    "label": "Nederlands",
    "englishName": "Dutch",
    "locale": "nl-NL"
  },
  {
    "code": "pl",
    "flag": "🇵🇱",
    "label": "Polski",
    "englishName": "Polish",
    "locale": "pl-PL"
  },
  {
    "code": "pt",
    "flag": "🇵🇹",
    "label": "Português",
    "englishName": "Portuguese",
    "locale": "pt-PT"
  },
  {
    "code": "uk",
    "flag": "🇺🇦",
    "label": "Українська",
    "englishName": "Ukrainian",
    "locale": "uk-UA"
  },
  {
    "code": "ru",
    "flag": "🇷🇺",
    "label": "Русский",
    "englishName": "Russian",
    "locale": "ru-RU"
  },
  {
    "code": "tr",
    "flag": "🇹🇷",
    "label": "Türkçe",
    "englishName": "Turkish",
    "locale": "tr-TR"
  },
  {
    "code": "ja",
    "flag": "🇯🇵",
    "label": "日本語",
    "englishName": "Japanese",
    "locale": "ja-JP"
  },
  {
    "code": "zh",
    "flag": "🇨🇳",
    "label": "中文",
    "englishName": "Chinese",
    "locale": "zh-CN"
  }
];
const SUPPORTED_CODE_SET = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));
export function isSupportedLanguageCode(v: unknown): v is LanguageCode { return typeof v === 'string' && SUPPORTED_CODE_SET.has(v); }
export function getLanguageOption(code: LanguageCode): LanguageOption { return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0]; }
export function detectInitialLanguage(): LanguageCode {
  if (typeof window !== 'undefined') {
    try { const s = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)?.trim().toLowerCase(); if (isSupportedLanguageCode(s)) return s; } catch {}
    try { const b = (window.navigator.language || window.navigator.languages?.[0] || '').trim().toLowerCase().split(/[-_]/)[0]; if (isSupportedLanguageCode(b)) return b; } catch {}
  }
  return 'de';
}
export function getCurrentAppLanguage(): LanguageCode { return detectInitialLanguage(); }
export type TranslationKey = keyof typeof de;
export type TranslationDict = Record<string, string>;
export type TranslateVars = Record<string, string | number>;
export const TRANSLATIONS: Record<LanguageCode, TranslationDict> = { de, en, fr, es, it, nl, pl, pt, uk, ru, tr, ja, zh };
export function translateKey(lang: LanguageCode, key: TranslationKey | (string & {}), varsOrFallback?: TranslateVars | string): string {
  const k = String(key);
  const fb = typeof varsOrFallback === 'string' ? varsOrFallback : undefined;
  const vars = typeof varsOrFallback === 'object' && varsOrFallback !== null ? varsOrFallback : undefined;
  const rawVal = TRANSLATIONS[lang]?.[k] ?? TRANSLATIONS.en?.[k] ?? TRANSLATIONS.de?.[k] ?? fb ?? k;
  if (!vars) return rawVal;
  return rawVal.replace(/\{(\w+)\}/g, (_m, t: string) => Object.prototype.hasOwnProperty.call(vars, t) ? String(vars[t]) : `{${t}}`);
}
