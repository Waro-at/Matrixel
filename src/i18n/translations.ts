import de from './locales/de.json';
import en from './locales/en.json';
import type { CloudProviderId, ColorPaletteId } from '../types/chat';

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
export function isSupportedLanguageCode(v: unknown): v is LanguageCode {
  return typeof v === 'string' && SUPPORTED_CODE_SET.has(v);
}
export function getLanguageOption(code: LanguageCode): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0];
}
export function detectInitialLanguage(): LanguageCode {
  if (typeof window !== 'undefined') {
    try {
      const s = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)?.trim().toLowerCase();
      if (isSupportedLanguageCode(s)) return s;
    } catch {}
    try {
      const b = (window.navigator.language || window.navigator.languages?.[0] || '').trim().toLowerCase().split(/[-_]/)[0];
      if (isSupportedLanguageCode(b)) return b;
    } catch {}
  }
  return 'de';
}
export function getCurrentAppLanguage(): LanguageCode {
  return detectInitialLanguage();
}

export type TranslationKey = keyof typeof de;
export type TranslationDict = Record<string, string>;
export type TranslateVars = Record<string, string | number>;

// Start-schlank: Deutsch & Englisch sofort synchron geladen; die 11 weiteren Sprachen laden bei Bedarf (~105 kB pro Sprache) nach!
export const TRANSLATIONS: Partial<Record<LanguageCode, TranslationDict>> = { de, en };

const LOCALE_LOADERS: Partial<Record<LanguageCode, () => Promise<{ default: TranslationDict }>>> = {
  fr: () => import('./locales/fr.json'),
  es: () => import('./locales/es.json'),
  it: () => import('./locales/it.json'),
  nl: () => import('./locales/nl.json'),
  pl: () => import('./locales/pl.json'),
  pt: () => import('./locales/pt.json'),
  uk: () => import('./locales/uk.json'),
  ru: () => import('./locales/ru.json'),
  tr: () => import('./locales/tr.json'),
  ja: () => import('./locales/ja.json'),
  zh: () => import('./locales/zh.json'),
};

const inFlightLoads: Partial<Record<LanguageCode, Promise<void>>> = {};
const localeListeners = new Set<() => void>();

export function subscribeLocaleDictionaryLoaded(listener: () => void): () => void {
  localeListeners.add(listener);
  return () => {
    localeListeners.delete(listener);
  };
}

export function ensureLanguageLoaded(lang: LanguageCode): Promise<void> {
  if (TRANSLATIONS[lang]) return Promise.resolve();
  const existing = inFlightLoads[lang];
  if (existing) return existing;
  const loader = LOCALE_LOADERS[lang];
  if (!loader) return Promise.resolve();
  const p = loader()
    .then((mod) => {
      TRANSLATIONS[lang] = mod.default;
      delete inFlightLoads[lang];
      localeListeners.forEach((fn) => fn());
    })
    .catch(() => {
      delete inFlightLoads[lang];
    });
  inFlightLoads[lang] = p;
  return p;
}

// Falls beim App-Start bereits eine Nicht-DE/EN-Sprache aktiv ist, sofort im Hintergrund vorladen:
if (typeof window !== 'undefined') {
  const initial = detectInitialLanguage();
  if (!TRANSLATIONS[initial]) {
    void ensureLanguageLoaded(initial);
  }
}

export function translateKey(
  lang: LanguageCode,
  key: TranslationKey | (string & {}),
  varsOrFallback?: TranslateVars | string
): string {
  const k = String(key);
  const fb = typeof varsOrFallback === 'string' ? varsOrFallback : undefined;
  const vars = typeof varsOrFallback === 'object' && varsOrFallback !== null ? varsOrFallback : undefined;
  if (!TRANSLATIONS[lang]) {
    void ensureLanguageLoaded(lang);
  }
  const rawVal = TRANSLATIONS[lang]?.[k] ?? en[k as TranslationKey] ?? de[k as TranslationKey] ?? fb ?? k;
  if (!vars) return rawVal;
  return rawVal.replace(/\{(\w+)\}/g, (_m, t: string) =>
    Object.prototype.hasOwnProperty.call(vars, t) ? String(vars[t]) : `{${t}}`
  );
}

export type TranslateFn = (key: TranslationKey | (string & {}), varsOrFallback?: TranslateVars | string) => string;

export function ct(lang: LanguageCode | string, key: string, vars?: TranslateVars): string {
  return translateKey(isSupportedLanguageCode(lang) ? lang : 'de', `conf.${key}`, vars);
}

const KNOWN_DEFAULT_SYSTEM_PROMPTS = new Set<string>([
  "Du bist Matrixel, ein präziser, hilfsbereiter KI-Assistent. Antworte klar, strukturiert und auf Deutsch, sofern der Nutzer keine andere Sprache verwendet.",
  "Du bist Matrixel, ein präziser, ruhiger und hilfreicher KI-Assistent. Antworte klar strukturiert, ehrlich bei Unsicherheiten und gib bei Code vollständige, direkt nutzbare Beispiele.",
  "You are Matrixel, a precise, helpful AI assistant. Respond clearly, in a structured manner, and in English unless the user uses another language.",
  "You are Matrixel, a precise, calm, and helpful AI assistant. Respond with clear structure, be honest about uncertainty, and provide complete, ready-to-use examples for code.",
  "Tu es Matrixel, un assistant IA précis et serviable. Réponds de manière claire, structurée et en français, sauf si l’utilisateur utilise une autre langue.",
  "Tu es Matrixel, un assistant IA précis, calme et serviable. Réponds de manière clairement structurée, sois honnête en cas d'incertitude et fournis des exemples complets et directement utilisables pour le code.",
  "Eres Matrixel, un asistente de IA preciso y servicial. Responde de forma clara, estructurada y en español, a menos que el usuario utilice otro idioma.",
  "Eres Matrixel, un asistente de IA preciso, tranquilo y útil. Responde con una estructura clara, sé honesto ante la incertidumbre y proporciona ejemplos completos y listos para usar en el código.",
  "Sei Matrixel, un assistente IA preciso e disponibile. Rispondi in modo chiaro, strutturato e in italiano, a meno che l’utente non utilizzi un’altra lingua.",
  "Sei Matrixel, un assistente IA preciso, calmo e disponibile. Rispondi in modo chiaro e strutturato, sii onesto in caso di incertezza e fornisci esempi completi e pronti all'uso per il codice.",
  "Je bent Matrixel, een nauwkeurige, behulpzame AI-assistent. Antwoord helder, gestructureerd en in het Nederlands, tenzij de gebruiker een andere taal gebruikt.",
  "Je bent Matrixel, een precieze, rustige en behulpzame AI-assistent. Antwoord duidelijk gestructureerd, wees eerlijk bij onzekerheid en geef bij code volledige, direct bruikbare voorbeelden.",
  "Jesteś Matrixel, precyzyjnym i pomocnym asystentem AI. Odpowiadaj jasno, przejrzyście i po polsku, chyba że użytkownik używa innego języka.",
  "Jesteś Matrixel, precyzyjnym, spokojnym i pomocnym asystentem AI. Odpowiadaj przejrzyście, bądź szczery w przypadku niepewności i podawaj kompletne, gotowe do użycia przykłady kodu.",
  "És o Matrixel, um assistente de IA preciso e prestativo. Responde de forma clara, estruturada e em português, a menos que o utilizador utilize outro idioma.",
  "Você é Matrixel, um assistente de IA preciso, calmo e prestativo. Responda de forma bem estruturada, seja honesto em caso de incerteza e forneça exemplos completos e prontos para uso no código.",
  "Ти — Matrixel, точний і корисний ШІ-асистент. Відповідай чітко, структуровано та українською мовою, якщо користувач не використовує іншу мову.",
  "Ти Matrixel, точний, спокійний і корисний ШІ-асистент. Відповідай чітко структуровано, будь чесним у разі невпевненості та надавай повні, готові до використання приклади коду.",
  "Ты — Matrixel, точный и полезный ИИ-ассистент. Отвечай чётко, структурированно и на русском языке, если пользователь не использует другой язык.",
  "Ты Matrixel, точный, спокойный и полезный ИИ-ассистент. Отвечай четко структурированно, будь честен при неуверенности и приводи полные, готовые к использованию примеры кода.",
  "Sen Matrixel’sin; özenli ve yardımsever bir yapay zekâ asistanısın. Kullanıcı başka bir dil kullanmadığı sürece net, düzenli ve Türkçe yanıt ver.",
  "Sen Matrixel'sin; hassas, sakin ve yardımsever bir yapay zeka asistanısın. Net bir şekilde yapılandırılmış yanıtlar ver, belirsizlik durumlarında dürüst ol ve kod için eksiksiz, doğrudan kullanılabilir örnekler sun.",
  "あなたはMatrixel、正確で親切なAIアシスタントです。ユーザーが他の言語を使用しない限り、明確かつ構造化された日本語で回答してください。",
  "あなたはMatrixel、正確で落ち着いた親切なAIアシスタントです。明確に構造化された回答をし、不確実な点については正直に伝え、コードについては完全ですぐに使える例を提供してください。",
  "你是 Matrixel，一位精准、乐于助人的 AI 助手。除非用户使用其他语言，否则请用清晰、有条理的中文回答。",
  "你是 Matrixel，一个精准、沉稳且乐于助人的 AI 助手。请以清晰的结构回答，在不确定时保持诚实，并在涉及代码时提供完整、可直接使用的示例。"
]);

export function isDefaultSystemPrompt(prompt: string | null | undefined): boolean {
  if (typeof prompt !== 'string') return false;
  const trimmed = prompt.trim();
  if (!trimmed) return false;
  return KNOWN_DEFAULT_SYSTEM_PROMPTS.has(trimmed);
}

export function getLocalizedDefaultSystemPrompt(lang: LanguageCode): string {
  return TRANSLATIONS[lang]?.['sys.defaultPrompt'] ?? en['sys.defaultPrompt'] ?? de['sys.defaultPrompt'];
}

export function localizePaletteName(id: ColorPaletteId, t: TranslateFn): string {
  return t(`pal.${id}.name`);
}

export function localizePaletteSubtitle(id: ColorPaletteId, t: TranslateFn): string {
  return t(`pal.${id}.subtitle`);
}

export function localizeProviderSummary(providerId: CloudProviderId, t: TranslateFn): string {
  return t(`prov.${providerId}.summary`);
}

export function localizeModelRole(roleKey: string, t: TranslateFn): string {
  return t(roleKey);
}

export function localizeModelContext(contextKey: string, t: TranslateFn): string {
  return t(contextKey);
}

export function localizeModelSpeed(speedKey: string, t: TranslateFn): string {
  return t(speedKey);
}

export function localizeModelCapability(capabilityKey: string, t: TranslateFn): string {
  return t(capabilityKey);
}

export function localizeModelTagline(
  model: { id: string; tagline: string; providerLabel?: string; provider?: string },
  t: TranslateFn
): string {
  if (model.tagline === 'modal.model.customTagline') {
    return t('modal.model.customTagline', {
      provider: model.providerLabel || model.provider || 'Cloud',
    });
  }
  return t(`modelTag.${model.id}`, model.tagline);
}
