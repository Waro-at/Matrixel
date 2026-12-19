import { chatAbspaltungsBus, type KiChatSplitBefehl } from './ChatAbspaltungsBus';

export class KiChatOsSchreibBruecke {
  private readonly ausgefuehrteSignaturen = new Set<string>();

  public bauePromptAnleitung(): string {
    return [
      '[KI-OS-STEUERUNG FÜR CHAT-ABSPALTUNG:]',
      'Wenn der Nutzer dich ausdrücklich bittet, den aktuellen Chat (oder einen Teilverlauf daraus) in einen neuen Chat abzuspalten, hänge am Ende deiner Antwort genau EINE Zeile in diesem Format an:',
      '<os_action>{"type":"split_chat","fromIndex":1,"toIndex":100,"title":"Neuer Chat-Titel","handoffNote":"Optionaler kurzer Kontext","switchToNew":false}</os_action>',
      'Regeln für split_chat:',
      '- "Verlauf 1 bis hierher / bis Nachricht X": "fromIndex":1 plus "toMessageId" oder "toText" oder "toIndex".',
      '- "Ab hier / ab Nachricht X": "fromMessageId" oder "fromText" oder "fromIndex" (ohne toIndex = bis zum aktuellen Ende).',
      '- Beliebiger Abschnitt (z. B. von heutigem Hallo bis Einstellungsmenü): "fromMessageId"/"fromText"/"fromIndex" kombiniert mit "toMessageId"/"toText"/"toIndex".',
      '- Gib diesen Tag NIEMALS ungefragt aus, sondern nur auf ausdrückliche Anweisung des Nutzers!',
    ].join('\n');
  }

  public wendeAntwortAktionenAn(rawText: string): {
    cleanedText: string;
    appliedCount: number;
  } {
    if (!rawText || !/<os_action>/i.test(rawText)) {
      return { cleanedText: rawText, appliedCount: 0 };
    }

    let appliedCount = 0;
    const befehle: KiChatSplitBefehl[] = [];

    const cleaned = rawText.replace(
      /^\s*<os_action>\s*(\{[^\n]*?\})\s*<\/os_action>\s*$/gim,
      (_full, jsonPart: string) => {
        try {
          const parsed = JSON.parse(jsonPart) as KiChatSplitBefehl;
          if (parsed && parsed.type === 'split_chat') {
            const sig = JSON.stringify(parsed);
            if (!this.ausgefuehrteSignaturen.has(sig)) {
              this.ausgefuehrteSignaturen.add(sig);
              befehle.push(parsed);
            }
            appliedCount += 1;
          }
        } catch (err) {
          console.warn('Fehler beim Lesen von <os_action>:', err);
        }
        return '';
      }
    );

    if (befehle.length > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => {
        for (const cmd of befehle) {
          chatAbspaltungsBus.kiAbspaltungAusfuehren(cmd);
        }
      }, 320);
    }

    return {
      cleanedText: cleaned.replace(/\n{3,}/g, '\n\n').trim(),
      appliedCount,
    };
  }
}

export const defaultKiChatOsSchreibBruecke = new KiChatOsSchreibBruecke();
