import { TRANSLATIONS, type LanguageCode } from '../translations';
import { deUiExtras, enUiExtras, flattenUiOverrides } from './schema';
import { frUiOverrides } from './fr';
import { esUiOverrides } from './es';
import { itUiOverrides } from './it';
import { nlUiOverrides } from './nl';
import { plUiOverrides } from './pl';
import { ptUiOverrides } from './pt';
import { ukUiOverrides } from './uk';
import { ruUiOverrides } from './ru';
import { trUiOverrides } from './tr';
import { jaUiOverrides } from './ja';
import { zhUiOverrides } from './zh';

export const FLAT_UI_OVERRIDES: Record<LanguageCode, Record<string, string>> = {
  de: flattenUiOverrides(deUiExtras),
  en: flattenUiOverrides(enUiExtras),
  fr: flattenUiOverrides(frUiOverrides),
  es: flattenUiOverrides(esUiOverrides),
  it: flattenUiOverrides(itUiOverrides),
  nl: flattenUiOverrides(nlUiOverrides),
  pl: flattenUiOverrides(plUiOverrides),
  pt: flattenUiOverrides(ptUiOverrides),
  uk: flattenUiOverrides(ukUiOverrides),
  ru: flattenUiOverrides(ruUiOverrides),
  tr: flattenUiOverrides(trUiOverrides),
  ja: flattenUiOverrides(jaUiOverrides),
  zh: flattenUiOverrides(zhUiOverrides),
};

let patched = false;

export function applyUiOverridesToTranslations(): void {
  if (patched) return;
  patched = true;
  for (const [lang, dict] of Object.entries(FLAT_UI_OVERRIDES) as Array<
    [LanguageCode, Record<string, string>]
  >) {
    const target = TRANSLATIONS[lang] as unknown as Record<string, string> | undefined;
    if (!target) continue;
    for (const [k, v] of Object.entries(dict)) {
      target[k] = v;
    }
  }
}

applyUiOverridesToTranslations();

export function hasUiOverride(key: string, lang: LanguageCode = 'de'): boolean {
  return (
    Object.prototype.hasOwnProperty.call(FLAT_UI_OVERRIDES[lang] ?? {}, key) ||
    Object.prototype.hasOwnProperty.call(FLAT_UI_OVERRIDES.en, key) ||
    Object.prototype.hasOwnProperty.call(FLAT_UI_OVERRIDES.de, key)
  );
}

export function translateUiOverride(
  lang: LanguageCode,
  key: string,
  vars?: Record<string, string | number>
): string {
  const dict = FLAT_UI_OVERRIDES[lang] ?? FLAT_UI_OVERRIDES.de;
  const raw =
    dict[key] ??
    FLAT_UI_OVERRIDES.en[key] ??
    FLAT_UI_OVERRIDES.de[key] ??
    key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, token: string) => {
    const val = vars[token];
    return val !== undefined && val !== null ? String(val) : `{${token}}`;
  });
}
