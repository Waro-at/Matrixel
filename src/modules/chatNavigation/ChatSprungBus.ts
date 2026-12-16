export interface TresorNachrichtenTreffer {
  msgId: string;
  msgIndex: number;
  role: string;
  snippet: string;
}

export interface ChatSprungAuftrag {
  suchBegriff?: string;
  conversationId?: string;
  messageId?: string;
  messageIndex?: number;
  highlightQuery?: string;
}

const SPRUNG_EVENT = 'matrixel:jump-to-message';

export class ChatSprungBus {
  private offenerSprung: ChatSprungAuftrag | null = null;

  public springeZuNachricht(auftrag: ChatSprungAuftrag): void {
    this.offenerSprung = auftrag;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent<ChatSprungAuftrag>(SPRUNG_EVENT, { detail: auftrag }));
    }
  }

  public holeOffenenSprung(conversationId?: string): ChatSprungAuftrag | null {
    if (!this.offenerSprung) return null;
    if (
      this.offenerSprung.conversationId &&
      conversationId &&
      this.offenerSprung.conversationId !== conversationId
    ) {
      return null;
    }
    const hit = this.offenerSprung;
    this.offenerSprung = null;
    return hit;
  }

  public abonnieren(handler: (auftrag: ChatSprungAuftrag) => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const listener = (ev: Event) => {
      const detail = (ev as CustomEvent<ChatSprungAuftrag>).detail;
      if (detail) handler(detail);
    };
    window.addEventListener(SPRUNG_EVENT, listener);
    return () => window.removeEventListener(SPRUNG_EVENT, listener);
  }
}

export const chatSprungBus = new ChatSprungBus();
