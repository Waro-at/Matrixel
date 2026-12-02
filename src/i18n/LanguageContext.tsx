import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  detectInitialLanguage,
  ensureLanguageLoaded,
  getLanguageOption,
  isSupportedLanguageCode,
  LANGUAGE_STORAGE_KEY,
  subscribeLocaleDictionaryLoaded,
  SUPPORTED_LANGUAGES,
  translateKey,
  type LanguageCode,
  type LanguageOption,
  type TranslateVars,
  type TranslationKey,
} from './translations';

export type AppTranslationKey = TranslationKey | (string & {});
interface LanguageContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  locale: string;
  languages: LanguageOption[];
  t: (key: AppTranslationKey, varsOrFallback?: TranslateVars | string) => string;
}
const LanguageContext = createContext<LanguageContextValue | null>(null);
export function translateGlobal(key: AppTranslationKey, varsOrFallback?: TranslateVars | string): string {
  return translateKey(detectInitialLanguage(), key, varsOrFallback);
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(() => detectInitialLanguage());
  const [dictTick, setDictTick] = useState(0);

  const setLanguage = useCallback((next: LanguageCode) => {
    const clean: LanguageCode = isSupportedLanguageCode(next) ? next : 'de';
    void ensureLanguageLoaded(clean);
    setLanguageState(clean);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, clean);
    } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    void ensureLanguageLoaded(language);
  }, [language]);

  useEffect(() => {
    return subscribeLocaleDictionaryLoaded(() => setDictTick((v) => v + 1));
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === LANGUAGE_STORAGE_KEY && isSupportedLanguageCode(e.newValue)) {
        void ensureLanguageLoaded(e.newValue);
        setLanguageState(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const option = useMemo(() => getLanguageOption(language), [language]);
  const t = useCallback(
    (key: AppTranslationKey, varsOrFallback?: TranslateVars | string) => {
      void dictTick;
      return translateKey(language, key, varsOrFallback);
    },
    [language, dictTick]
  );
  const value = useMemo<LanguageContextValue>(
    () => ({ language, setLanguage, locale: option.locale, languages: SUPPORTED_LANGUAGES, t }),
    [language, setLanguage, option.locale, t]
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useTranslation(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (ctx) return ctx;
  const fb = detectInitialLanguage();
  return {
    language: fb,
    setLanguage: () => {},
    locale: getLanguageOption(fb).locale,
    languages: SUPPORTED_LANGUAGES,
    t: (key, v) => translateKey(fb, key, v),
  };
}
