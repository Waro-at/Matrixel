import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  detectInitialLanguage,
  getLanguageOption,
  isSupportedLanguageCode,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  translateKey,
  type LanguageCode,
  type LanguageOption,
  type TranslationKey,
} from './translations';
import {
  getModalT,
  isModalTranslationKey,
} from './modalTranslations';
import {
  hasUiOverride,
  translateUiOverride,
} from './uiOverrides';

export type AppTranslationKey = TranslationKey | (string & {});

interface LanguageContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  locale: string;
  languages: LanguageOption[];
  t: (key: AppTranslationKey, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function resolveAnyTranslation(
  lang: LanguageCode,
  key: AppTranslationKey,
  vars?: Record<string, string | number>
): string {
  if (isModalTranslationKey(key, lang)) {
    return getModalT(lang)(key, vars);
  }
  if (hasUiOverride(key, lang)) {
    return translateUiOverride(lang, key, vars);
  }
  return translateKey(lang, key as TranslationKey, vars);
}

export function translateGlobal(
  key: AppTranslationKey,
  vars?: Record<string, string | number>
): string {
  return resolveAnyTranslation(detectInitialLanguage(), key, vars);
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(() => detectInitialLanguage());

  const setLanguage = useCallback((next: LanguageCode) => {
    const clean: LanguageCode = isSupportedLanguageCode(next) ? next : 'de';
    setLanguageState(clean);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, clean);
      } catch {
        // Ignore storage write errors
      }
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === LANGUAGE_STORAGE_KEY && isSupportedLanguageCode(e.newValue)) {
        setLanguageState(e.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const option = useMemo(() => getLanguageOption(language), [language]);

  const t = useCallback(
    (key: AppTranslationKey, vars?: Record<string, string | number>) =>
      resolveAnyTranslation(language, key, vars),
    [language]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      locale: option.locale,
      languages: SUPPORTED_LANGUAGES,
      t,
    }),
    [language, setLanguage, option.locale, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useTranslation(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (ctx) return ctx;
  const fallbackLang = detectInitialLanguage();
  return {
    language: fallbackLang,
    setLanguage: () => {},
    locale: getLanguageOption(fallbackLang).locale,
    languages: SUPPORTED_LANGUAGES,
    t: (key: AppTranslationKey, vars?: Record<string, string | number>) =>
      resolveAnyTranslation(fallbackLang, key, vars),
  };
}
