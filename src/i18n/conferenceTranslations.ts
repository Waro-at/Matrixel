import { isSupportedLanguageCode, translateKey, type LanguageCode } from './translations';
export type ConferenceTranslationKey = string;
export function ct(lang: LanguageCode | string, key: ConferenceTranslationKey, vars?: Record<string, string | number>): string {
  return translateKey(isSupportedLanguageCode(lang) ? lang : 'de', `conf.${key}`, vars);
}
