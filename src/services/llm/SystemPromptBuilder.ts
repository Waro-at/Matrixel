import type { ChatMessage, EngineProfile } from '../../types/chat';
import { getCurrentAppLanguage, getLanguageOption, translateKey } from '../../i18n/translations';
import { getProviderDisplayMeta } from '../../constants/avatars';

export function formatCurrentGermanDate(date = new Date()): string {
  const lang = getCurrentAppLanguage();
  const locale = getLanguageOption(lang).locale;
  try {
    return date.toLocaleDateString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}.${month}.${year}`;
  }
}

function normalizeComparableModelName(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  const colonIdx = trimmed.indexOf(':');
  if (
    colonIdx > 0 &&
    /^(gemini|openrouter|anthropic|openai|mistral):/i.test(trimmed)
  ) {
    return trimmed.slice(colonIdx + 1).trim().toLowerCase();
  }
  return trimmed.toLowerCase();
}

export function detectModelHandoff(
  messages: ChatMessage[],
  currentModelName: string,
  currentProviderLabel: string
): { switched: boolean; previousProviderLabel?: string; previousModelName?: string } {
  const lastAssistantMsg = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' && !m.isError);
  if (!lastAssistantMsg) {
    return { switched: false };
  }

  const prevMeta = getProviderDisplayMeta(
    lastAssistantMsg.modelProvider,
    lastAssistantMsg.modelLabel || lastAssistantMsg.modelName || lastAssistantMsg.senderName
  );
  const prevRawModel = (lastAssistantMsg.modelName || lastAssistantMsg.modelLabel || '').trim();
  const prevNorm = normalizeComparableModelName(prevRawModel);
  const currNorm = normalizeComparableModelName(currentModelName);

  const providerChanged =
    prevMeta.label.toLowerCase() !== currentProviderLabel.toLowerCase();
  const modelChanged = Boolean(prevNorm && currNorm && prevNorm !== currNorm);

  return {
    switched: providerChanged || modelChanged,
    previousProviderLabel: prevMeta.label,
    previousModelName: prevRawModel || undefined,
  };
}

export function buildDynamicSystemPrompt(
  basePrompt: string,
  options: {
    webSearchEnabled: boolean;
    provider: ProfileProviderType;
    localWebContext?: string;
    currentModelName?: string;
    currentProviderLabel?: string;
    switchedFromOtherModel?: boolean;
  }
): string {
  const lang = getCurrentAppLanguage();
  const langOption = getLanguageOption(lang);
  const todayStr = formatCurrentGermanDate();
  const dateDirective = translateKey(lang, 'llm.sysDateDirective', { date: todayStr });
  const languageDirective = translateKey(lang, 'llm.sysLanguageDirective', {
    language: langOption.englishName,
    nativeLanguage: langOption.label,
  });

  const webDirective = options.webSearchEnabled
    ? translateKey(lang, 'llm.sysWebOnlineDirective')
    : translateKey(lang, 'llm.sysWebOfflineDirective');

  const conferenceDirective = translateKey(lang, 'llm.sysConferenceDirective');

  const modelLabel = options.currentModelName?.trim() || 'AI';
  const providerLabel = options.currentProviderLabel?.trim() || 'Matrixel';
  const currentModelDisplayName =
    providerLabel &&
    providerLabel !== 'KI' &&
    modelLabel.toLowerCase() !== providerLabel.toLowerCase()
      ? `${providerLabel} • ${modelLabel}`
      : providerLabel && providerLabel !== 'KI'
      ? providerLabel
      : modelLabel;

  const conferenceIdentityRule = `WICHTIG (Konferenz-Modus): Deine eigene Identität ist "[KI ${currentModelDisplayName}]". Im Gesprächsverlauf können auch Antworten anderer KIs (z. B. "[KI ...]:") oder verschiedener menschlicher Teilnehmer ("[Name]:") stehen. Halte dich NIEMALS für eine andere KI aus dem Verlauf! Beginne deine Antwort nicht mit dem Namen einer anderen KI.`;

  const isGerman = String(lang).toLowerCase().startsWith('de');
  const thinkingLangDirective = isGerman
    ? 'WICHTIG (Denk-Sprache / Reasoning): Formuliere zwingend AUCH dein gesamtes internes Denken (<think>-Block, alle Überlegungen und alle Zwischenüberschriften) von der ersten bis zur letzten Silbe vollständig auf Deutsch, damit der Nutzer live auf Deutsch mitlesen kann! Verwende im Denkblock keine englischen Überschriften oder Sätze.'
    : '';
  const identityDirective = isGerman
    ? options.switchedFromOtherModel
      ? `Identität: Du bist aktuell ${modelLabel} (${providerLabel}). Der Nutzer hat gerade zu dir gewechselt; übernimm niemals Rollen-Präfixe oder Identitäten früherer Modelle.`
      : `Identität: Du bist ${modelLabel} (${providerLabel}). Antworte und denke aus deiner eigenen Perspektive auf Deutsch, ohne Präfixe früherer Antworten zu übernehmen.`
    : options.switchedFromOtherModel
      ? `Identity: You are currently ${modelLabel} (${providerLabel}). The user just switched to you; never adopt previous models' prefixes or identities.`
      : `Identity: You are ${modelLabel} (${providerLabel}). Respond from your own perspective without adopting prefixes from earlier turns.`;

  const noPrefixDirective = translateKey(lang, 'llm.sysNoPrefixDirective');
  const thinkingAmpelDirective = isGerman
    ? 'TOKEN- & THINKING-AMPEL (PFLICHT AM ANTWORTENDE): Hänge ganz am Ende jeder Antwort in einer eigenen letzten Zeile genau EIN Steuer-Tag im Format <thinking_ampel>{"level":"green|yellow|red","next":"Kurze Begründung, welche Denktiefe der nächste Schritt braucht","save":"Konkreter Tipp zum Token-Sparen"}</thinking_ampel> an. Wähle "green" (Niedrig/Minimal) für reine Befehls-Ausführungen, kurze Rückfragen oder Bestätigungen; "yellow" (Mittel) für normale Code-/Text-Aufgaben; "red" (Hoch/Maximal) nur für komplexe Mehrdatei-Architektur oder schwierige Fehlersuche.'
    : 'TOKEN & THINKING TRAFFIC LIGHT: Append exactly one final line <thinking_ampel>{"level":"green|yellow|red","next":"Short reason for next turn thinking depth","save":"Concrete token-saving tip"}</thinking_ampel> at the very end of every reply.';


  return [
    basePrompt.trim(),
    dateDirective,
    languageDirective,
    webDirective,
    conferenceDirective,
    conferenceIdentityRule,
    thinkingLangDirective,
    identityDirective,
    noPrefixDirective,
    thinkingAmpelDirective,
  ]
    .filter(Boolean)
    .join('\n\n');
}

type ProfileProviderType = EngineProfile['provider'];

/**
 * OOP-Bauer für dynamische System-Prompts (Datum, Modell-Übergabe & Kontext-Injection).
 */
export class SystemPromptBuilder {
  public formatGermanDate(date = new Date()): string {
    return formatCurrentGermanDate(date);
  }

  public build(...args: Parameters<typeof buildDynamicSystemPrompt>) {
    return buildDynamicSystemPrompt(...args);
  }
}

export const defaultSystemPromptBuilder = new SystemPromptBuilder();
