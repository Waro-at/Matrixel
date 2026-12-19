export interface KiChatSplitBefehl {
  type: 'split_chat';
  fromMessageId?: string;
  toMessageId?: string;
  fromIndex?: number;
  toIndex?: number;
  fromText?: string;
  toText?: string;
  title?: string;
  handoffNote?: string;
  switchToNew?: boolean;
}

export type ChatAbspaltungsAktion =
  | { typ: 'direkt-ab-hier'; startMessageId: string }
  | { typ: 'bis-hierher'; endMessageId: string }
  | { typ: 'ki-abspaltung'; befehl: KiChatSplitBefehl };

export type ChatAbspaltungsListener = (aktion: ChatAbspaltungsAktion) => void;

export class ChatAbspaltungsBus {
  private readonly hoerer = new Set<ChatAbspaltungsListener>();

  public abonnieren(fn: ChatAbspaltungsListener): () => void {
    this.hoerer.add(fn);
    return () => {
      this.hoerer.delete(fn);
    };
  }

  public direktAbHierImportieren(startMessageId: string): void {
    this.sende({ typ: 'direkt-ab-hier', startMessageId });
  }

  public verlaufBisHierherAbspalten(endMessageId: string): void {
    this.sende({ typ: 'bis-hierher', endMessageId });
  }

  public kiAbspaltungAusfuehren(befehl: KiChatSplitBefehl): void {
    this.sende({ typ: 'ki-abspaltung', befehl });
  }

  private sende(aktion: ChatAbspaltungsAktion): void {
    for (const fn of this.hoerer) {
      fn(aktion);
    }
  }
}

export const chatAbspaltungsBus = new ChatAbspaltungsBus();
