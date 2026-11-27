export interface ContextMenuLabels {
  paste: string;
  copy: string;
  cut: string;
  selectAll: string;
  fixWord: string;
  quote: string;
  copySelection: string;
  copyMessage: string;
}

export const CONTEXT_MENU_LABELS: Record<string, ContextMenuLabels> = {
  de: {
    paste: 'Einfügen',
    copy: 'Kopieren',
    cut: 'Ausschneiden',
    selectAll: 'Alles auswählen',
    fixWord: 'Wort korrigieren',
    quote: 'Als Zitat antworten',
    copySelection: 'Auswahl kopieren',
    copyMessage: 'Nachricht kopieren',
  },
  en: {
    paste: 'Paste',
    copy: 'Copy',
    cut: 'Cut',
    selectAll: 'Select all',
    fixWord: 'Correct word',
    quote: 'Reply with quote',
    copySelection: 'Copy selection',
    copyMessage: 'Copy message',
  },
  fr: {
    paste: 'Coller',
    copy: 'Copier',
    cut: 'Couper',
    selectAll: 'Tout sélectionner',
    fixWord: 'Corriger le mot',
    quote: 'Répondre en citant',
    copySelection: 'Copier la sélection',
    copyMessage: 'Copier le message',
  },
  es: {
    paste: 'Pegar',
    copy: 'Copiar',
    cut: 'Cortar',
    selectAll: 'Seleccionar todo',
    fixWord: 'Corregir palabra',
    quote: 'Responder citando',
    copySelection: 'Copiar selección',
    copyMessage: 'Copiar mensaje',
  },
  it: {
    paste: 'Incolla',
    copy: 'Copia',
    cut: 'Taglia',
    selectAll: 'Seleziona tutto',
    fixWord: 'Correggi parola',
    quote: 'Rispondi citando',
    copySelection: 'Copia selezione',
    copyMessage: 'Copia messaggio',
  },
  nl: {
    paste: 'Plakken',
    copy: 'Kopiëren',
    cut: 'Knippen',
    selectAll: 'Alles selecteren',
    fixWord: 'Woord corrigeren',
    quote: 'Antwoorden met citaat',
    copySelection: 'Selectie kopiëren',
    copyMessage: 'Bericht kopiëren',
  },
  pl: {
    paste: 'Wklej',
    copy: 'Kopiuj',
    cut: 'Wytnij',
    selectAll: 'Zaznacz wszystko',
    fixWord: 'Popraw słowo',
    quote: 'Odpowiedz z cytatem',
    copySelection: 'Kopiuj zaznaczenie',
    copyMessage: 'Kopiuj wiadomość',
  },
  pt: {
    paste: 'Colar',
    copy: 'Copiar',
    cut: 'Recortar',
    selectAll: 'Selecionar tudo',
    fixWord: 'Corrigir palavra',
    quote: 'Responder com citação',
    copySelection: 'Copiar seleção',
    copyMessage: 'Copiar mensagem',
  },
  uk: {
    paste: 'Вставити',
    copy: 'Копіювати',
    cut: 'Вирізати',
    selectAll: 'Виділити все',
    fixWord: 'Виправити слово',
    quote: 'Відповісти з цитатою',
    copySelection: 'Копіювати виділене',
    copyMessage: 'Копіювати повідомлення',
  },
  ru: {
    paste: 'Вставить',
    copy: 'Копировать',
    cut: 'Вырезать',
    selectAll: 'Выделить всё',
    fixWord: 'Исправить слово',
    quote: 'Ответить с цитатой',
    copySelection: 'Копировать выделенное',
    copyMessage: 'Копировать сообщение',
  },
  tr: {
    paste: 'Yapıştır',
    copy: 'Kopyala',
    cut: 'Kes',
    selectAll: 'Tümünü seç',
    fixWord: 'Kelimeyi düzelt',
    quote: 'Alıntılayarak yanıtla',
    copySelection: 'Seçimi kopyala',
    copyMessage: 'Mesajı kopyala',
  },
  ja: {
    paste: '貼り付け',
    copy: 'コピー',
    cut: '切り取り',
    selectAll: 'すべて選択',
    fixWord: '単語を修正',
    quote: '引用して返信',
    copySelection: '選択範囲をコピー',
    copyMessage: 'メッセージをコピー',
  },
  zh: {
    paste: '粘贴',
    copy: '复制',
    cut: '剪切',
    selectAll: '全选',
    fixWord: '修正单词',
    quote: '引用回复',
    copySelection: '复制所选内容',
    copyMessage: '复制消息',
  },
};

export function getContextMenuLabels(language: string): ContextMenuLabels {
  return CONTEXT_MENU_LABELS[language] ?? CONTEXT_MENU_LABELS.en;
}
