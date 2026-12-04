import type { LanguageCode } from '../../i18n/translations';
import type { HebammeTourStep, HebammeWindowId } from './hebammeTourCatalog';
import { HEBAMME_STEPS_EN, HEBAMME_STEPS_OTHER_LOCALES } from './hebammeTourEn';

export interface HebammeUiStrings {
  helpAndTour: string;
  startTour: string;
  fieldInfo: string;
  fieldInfoPrefix: string;
  closeHelp: string;
  voiceOn: string;
  voicePausedText: string;
  textOnly: string;
  readAloud: string;
  stop: string;
  back: string;
  next: string;
  done: string;
  pauseReading: string;
  resumeReading: string;
  welcomeBadge: string;
  welcomeHeadline: string;
  welcomeSubtext: string;
  welcomeCtaTitle: string;
  welcomeCtaSub: string;
  welcomeStartBtn: string;
  welcomeConnectAi: string;
  welcomeInspectBtn: string;
}

const UI_DE: HebammeUiStrings = {
  helpAndTour: 'Hilfe & Führung',
  startTour: 'Führung starten',
  fieldInfo: 'Feld-Info (antippen)',
  fieldInfoPrefix: 'Feld-Info',
  closeHelp: 'Hilfe schließen',
  voiceOn: 'Ton ein',
  voicePausedText: 'Ton pausiert (Text)',
  textOnly: 'Nur Text',
  readAloud: 'Vorlesen',
  stop: 'Stopp',
  back: 'Zurück',
  next: 'Weiter',
  done: 'Fertig',
  pauseReading: 'Pausieren',
  resumeReading: 'Weiter vorlesen',
  welcomeBadge: 'Unsere Empfehlung zum Start',
  welcomeHeadline: 'Darf ich dir in einer kurzen Vorstellungsrunde dein neues Zuhause zeigen?',
  welcomeSubtext: 'Lehn dich einfach zurück – ich führe dich mit Stimme und Leuchtrahmen entspannt über deinen neuen KI-Arbeitsplatz, das 3-Ebenen-Gedächtnis und deine Werkzeuge.',
  welcomeCtaTitle: '✨ Kurze Vorstellungsrunde starten',
  welcomeCtaSub: 'Mit Stimme & Leuchtrahmen · jederzeit pausierbar',
  welcomeStartBtn: '★ START',
  welcomeConnectAi: 'KI-Schlüssel / Heim-PC verbinden',
  welcomeInspectBtn: 'Knöpfe selbst antippen (Feld-Info)',
};

const UI_EN: HebammeUiStrings = {
  helpAndTour: 'Help & Guided Tour',
  startTour: 'Start guided tour',
  fieldInfo: 'Field info (tap any control)',
  fieldInfoPrefix: 'Field Info',
  closeHelp: 'Close help',
  voiceOn: 'Voice on',
  voicePausedText: 'Voice paused (text)',
  textOnly: 'Text only',
  readAloud: 'Read aloud',
  stop: 'Stop',
  back: 'Back',
  next: 'Next',
  done: 'Done',
  pauseReading: 'Pause',
  resumeReading: 'Resume reading',
  welcomeBadge: 'Recommended first step',
  welcomeHeadline: 'May I show you around your new AI workspace in a quick guided tour?',
  welcomeSubtext: 'Sit back and relax — I will guide you with voice and glowing highlights through your sovereign AI workspace, 3-tier memory, and tools.',
  welcomeCtaTitle: '✨ Start quick guided tour',
  welcomeCtaSub: 'With voice & spotlight · pause anytime',
  welcomeStartBtn: '★ START',
  welcomeConnectAi: 'Connect API key / Home PC',
  welcomeInspectBtn: 'Tap buttons yourself (Field Info)',
};

const UI_OVERRIDES: Record<string, Partial<HebammeUiStrings>> = {
  ko: { helpAndTour: "도움말 및 가이드 투어", startTour: "가이드 투어 시작", fieldInfo: "버튼 설명 (탭하기)", fieldInfoPrefix: "설명", voiceOn: "음성 켜짐", textOnly: "텍스트만", readAloud: "읽어주기", stop: "중지", back: "이전", next: "다음", done: "완료", welcomeCtaTitle: "✨ 빠른 가이드 투어 시작", welcomeConnectAi: "API 키 / 홈 PC 연결", welcomeInspectBtn: "직접 버튼 눌러보기 (설명)" },
  uk: { helpAndTour: "Допомога та огляд", startTour: "Почати огляд", fieldInfo: "Опис кнопок", fieldInfoPrefix: "Інфо", voiceOn: "Звук увімк.", textOnly: "Лише текст", readAloud: "Озвучити", stop: "Стоп", back: "Назад", next: "Далі", done: "Готово", welcomeCtaTitle: "✨ Почати короткий огляд", welcomeConnectAi: "Ключ API / Домашній ПК", welcomeInspectBtn: "Натискати кнопки (Інфо)" },
  fr: { helpAndTour: 'Aide & visite guidée', startTour: 'Démarrer la visite', fieldInfo: 'Info-bulle (toucher)', fieldInfoPrefix: 'Info', voiceOn: 'Audio activé', textOnly: 'Texte seul', readAloud: 'Lire', stop: 'Arrêter', back: 'Retour', next: 'Suivant', done: 'Terminé', welcomeCtaTitle: '✨ Démarrer la visite guidée', welcomeConnectAi: 'Connecter clé API / PC local', welcomeInspectBtn: 'Toucher les boutons (Info)' },
  es: { helpAndTour: 'Ayuda y visita guiada', startTour: 'Iniciar recorrido', fieldInfo: 'Info de campo (tocar)', fieldInfoPrefix: 'Info', voiceOn: 'Voz activa', textOnly: 'Solo texto', readAloud: 'Leer', stop: 'Detener', back: 'Atrás', next: 'Siguiente', done: 'Listo', welcomeCtaTitle: '✨ Iniciar visita guiada', welcomeConnectAi: 'Conectar clave API / PC local', welcomeInspectBtn: 'Tocar botones (Info)' },
  it: { helpAndTour: 'Aiuto e tour guidato', startTour: 'Avvia il tour', fieldInfo: 'Info campo (tocca)', fieldInfoPrefix: 'Info', voiceOn: 'Voce attiva', textOnly: 'Solo testo', readAloud: 'Leggi', stop: 'Ferma', back: 'Indietro', next: 'Avanti', done: 'Fine', welcomeCtaTitle: '✨ Avvia tour guidato', welcomeConnectAi: 'Collega chiave API / PC locale', welcomeInspectBtn: 'Tocca i pulsanti (Info)' },
  pt: { helpAndTour: 'Ajuda e tour guiado', startTour: 'Iniciar tour', fieldInfo: 'Info do botão (tocar)', fieldInfoPrefix: 'Info', voiceOn: 'Voz ativa', textOnly: 'Apenas texto', readAloud: 'Ler', stop: 'Parar', back: 'Voltar', next: 'Seguinte', done: 'Concluir', welcomeCtaTitle: '✨ Iniciar tour guiado', welcomeConnectAi: 'Conectar chave API / PC local', welcomeInspectBtn: 'Tocar botões (Info)' },
  nl: { helpAndTour: 'Hulp & rondleiding', startTour: 'Rondleiding starten', fieldInfo: 'Veld-info (aantikken)', fieldInfoPrefix: 'Veld-info', voiceOn: 'Stem aan', textOnly: 'Alleen tekst', readAloud: 'Voorlezen', stop: 'Stop', back: 'Terug', next: 'Volgende', done: 'Klaar', welcomeCtaTitle: '✨ Korte rondleiding starten', welcomeConnectAi: 'API-sleutel / Thuis-PC koppelen', welcomeInspectBtn: 'Zelf knoppen aantikken' },
  pl: { helpAndTour: 'Pomoc i przewodnik', startTour: 'Rozpocznij przewodnik', fieldInfo: 'Opis pola (dotknij)', fieldInfoPrefix: 'Opis', voiceOn: 'Głos wł.', textOnly: 'Tylko tekst', readAloud: 'Czytaj', stop: 'Stop', back: 'Wstecz', next: 'Dalej', done: 'Gotowe', welcomeCtaTitle: '✨ Rozpocznij krótki przewodnik', welcomeConnectAi: 'Połącz klucz API / PC domowy', welcomeInspectBtn: 'Dotknij przycisków (Opis)' },
  tr: { helpAndTour: 'Yardım ve Rehber', startTour: 'Turu başlat', fieldInfo: 'Alan bilgisi (dokun)', fieldInfoPrefix: 'Bilgi', voiceOn: 'Ses açık', textOnly: 'Yalnızca metin', readAloud: 'Sesli oku', stop: 'Durdur', back: 'Geri', next: 'İleri', done: 'Bitti', welcomeCtaTitle: '✨ Kısa tanıtım turunu başlat', welcomeConnectAi: 'API anahtarı / Ev PC bağla', welcomeInspectBtn: 'Düğmelere dokun (Bilgi)' },
  ru: { helpAndTour: 'Помощь и обзор', startTour: 'Начать обзор', fieldInfo: 'Описание кнопок', fieldInfoPrefix: 'Инфо', voiceOn: 'Звук вкл.', textOnly: 'Только текст', readAloud: 'Озвучить', stop: 'Стоп', back: 'Назад', next: 'Далее', done: 'Готово', welcomeCtaTitle: '✨ Начать краткий обзор', welcomeConnectAi: 'Ключ API / Домашний ПК', welcomeInspectBtn: 'Нажимать кнопки (Инфо)' },
  zh: { helpAndTour: '帮助与导览', startTour: '开始导览', fieldInfo: '按钮说明（点击查看）', fieldInfoPrefix: '说明', voiceOn: '语音开启', textOnly: '仅文字', readAloud: '朗读', stop: '停止', back: '上一步', next: '下一步', done: '完成', welcomeCtaTitle: '✨ 开始快速导览', welcomeConnectAi: '连接 API 密钥 / 家用电脑', welcomeInspectBtn: '自由点击按钮查看说明' },
  ja: { helpAndTour: 'ヘルプとガイドツアー', startTour: 'ガイドツアーを開始', fieldInfo: 'ボタン説明（タップ）', fieldInfoPrefix: '説明', voiceOn: '音声オン', textOnly: 'テキストのみ', readAloud: '読み上げ', stop: '停止', back: '戻る', next: '次へ', done: '完了', welcomeCtaTitle: '✨ クイックガイドを開始', welcomeConnectAi: 'APIキー / 自宅PCを接続', welcomeInspectBtn: 'ボタンをタップして確認' },
  ar: { helpAndTour: 'المساعدة والجولة الإرشادية', startTour: 'بدء الجولة الإرشادية', fieldInfo: 'معلومات الأزرار', fieldInfoPrefix: 'معلومة', voiceOn: 'الصوت مفعّل', textOnly: 'نص فقط', readAloud: 'قراءة صوتية', stop: 'إيقاف', back: 'السابق', next: 'التالي', done: 'تم', welcomeCtaTitle: '✨ ابدأ الجولة التعريفية', welcomeConnectAi: 'ربط مفتاح API / حاسوب المنزل', welcomeInspectBtn: 'اضغط على الأزرار للتعرّف عليها' },
};

export function getHebammeUiStrings(lang: LanguageCode): HebammeUiStrings {
  if (lang === 'de') return UI_DE;
  if (lang === 'en') return UI_EN;
  return { ...UI_EN, ...(UI_OVERRIDES[lang] ?? {}) };
}

export const HEBAMME_SPEECH_EN_PART_1 =
  'Hi, I am Matrixel! Great to have you here. I am not just an ordinary chat, but your personal sovereign AI workspace — and your guide right inside the app.';

export const HEBAMME_SPEECH_EN_PART_2 =
  'Sit back for a moment: Right here on your golden welcome card, I recommend starting our short guided tour with voice! Just click the big glowing button and I will walk you through your new workspace. And whenever you want to mute my voice, simply click the speaker icon at the bottom right.';

export const HEBAMME_GREETING_MARKDOWN_EN = `Hi, I'm **Matrixel**! Great that we're connected.

I'm not just a regular chat, but your personal AI workspace — and your built-in companion.

Whenever you'd like to turn my voice on or off, just click the **🔊 speaker** icon at the bottom right of the input box. And if you're ever looking for a feature: simply ask me in the chat!`;

/**
 * Löst für einen Hilfe-Schritt getrennt den sichtbaren Anzeigetext (alle 13 Landessprachen)
 * und die gesprochene Audiospur auf:
 * - Deutsch ('de') -> Text Deutsch + Audio Deutsch (.mp3)
 * - Englisch ('en') -> Text Englisch + Audio Englisch (.mp3)
 * - Alle anderen 11 Sprachen -> Text in Landessprache (Fallback Englisch) + Audio Englisch (.mp3)!
 */
export function resolveLocalizedHebammeStep(
  windowId: HebammeWindowId | null,
  step: HebammeTourStep,
  lang: LanguageCode
): {
  title: string;
  body: string;
  tip: string;
  audioText: string;
  audioLang: 'de' | 'en';
} {
  if (lang === 'de') {
    return {
      title: step.title,
      body: step.spoken,
      tip: step.tip,
      audioText: step.spoken,
      audioLang: 'de',
    };
  }

  const compositeKey = windowId ? `${windowId}:${step.spotId}` : step.spotId;
  const enCopy = HEBAMME_STEPS_EN[compositeKey] ?? HEBAMME_STEPS_EN[step.spotId];
  const localeMap = lang !== 'en' ? HEBAMME_STEPS_OTHER_LOCALES[lang] : undefined;
  const localCopy = localeMap?.[compositeKey] ?? localeMap?.[step.spotId];

  const displayCopy = localCopy ?? enCopy;
  return {
    title: displayCopy?.title ?? step.title,
    body: displayCopy?.spoken ?? step.spoken,
    tip: displayCopy?.tip ?? step.tip,
    // Audio bleibt für alle Nicht-Deutsch-Sprachen gezielt auf Englisch (falls englischer Satz hinterlegt ist)
    audioText: enCopy?.spoken ?? step.spoken,
    audioLang: enCopy ? 'en' : 'de',
  };
}
