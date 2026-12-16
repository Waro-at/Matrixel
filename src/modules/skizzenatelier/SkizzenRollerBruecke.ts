import type { SkizzenModusId } from './SkizzenModelle';

export interface SkizzenRollerStartAuftrag {
  pageId: string;
  pageTitle: string;
  folderName: string;
  modus: SkizzenModusId;
  linkedConversationId?: string | null;
  selectedModelKey: string;
  prompt: string;
  sketchFile: File;
}

export interface SkizzenRollerAntwortEreignis {
  pageId: string;
  conversationId: string;
  latestAssistantText: string;
  autoApplyIfEmpty: boolean;
}

const KI_MODELL_SCHLUESSEL = 'matrixel.skizzenatelier.kiModell.v1';
const EV_START = 'matrixel:skizzen-roller-start';
const EV_OPEN = 'matrixel:skizzen-roller-open-chat';
const EV_PULL = 'matrixel:skizzen-roller-pull-latest';
const EV_ANSWER = 'matrixel:skizzen-roller-answer';

export class SkizzenRollerBruecke {
  public ladeGewaeltesKiModell(): string {
    try {
      return window.localStorage.getItem(KI_MODELL_SCHLUESSEL) || 'auto';
    } catch {
      return 'auto';
    }
  }

  public speichereGewaeltesKiModell(modellKey: string): void {
    try {
      window.localStorage.setItem(KI_MODELL_SCHLUESSEL, modellKey || 'auto');
    } catch {}
  }

  public starteRollerGespraech(auftrag: SkizzenRollerStartAuftrag): void {
    window.dispatchEvent(new CustomEvent<SkizzenRollerStartAuftrag>(EV_START, { detail: auftrag }));
  }

  public oeffneVerknuepftesGespraech(conversationId: string): void {
    window.dispatchEvent(new CustomEvent<{ conversationId: string }>(EV_OPEN, { detail: { conversationId } }));
  }

  public holeNeuesteAntwortAusGespraech(pageId: string, conversationId: string): void {
    window.dispatchEvent(
      new CustomEvent<{ pageId: string; conversationId: string }>(EV_PULL, {
        detail: { pageId, conversationId },
      })
    );
  }

  public meldeAntwortAnBlatt(ereignis: SkizzenRollerAntwortEreignis): void {
    window.dispatchEvent(new CustomEvent<SkizzenRollerAntwortEreignis>(EV_ANSWER, { detail: ereignis }));
  }

  public abonniereStart(fn: (a: SkizzenRollerStartAuftrag) => void): () => void {
    const h = (e: Event) => fn((e as CustomEvent<SkizzenRollerStartAuftrag>).detail);
    window.addEventListener(EV_START, h);
    return () => window.removeEventListener(EV_START, h);
  }

  public abonniereOeffnen(fn: (conversationId: string) => void): () => void {
    const h = (e: Event) => fn((e as CustomEvent<{ conversationId: string }>).detail.conversationId);
    window.addEventListener(EV_OPEN, h);
    return () => window.removeEventListener(EV_OPEN, h);
  }

  public abonnierePull(fn: (d: { pageId: string; conversationId: string }) => void): () => void {
    const h = (e: Event) => fn((e as CustomEvent<{ pageId: string; conversationId: string }>).detail);
    window.addEventListener(EV_PULL, h);
    return () => window.removeEventListener(EV_PULL, h);
  }

  public abonniereBlattAntwort(fn: (e: SkizzenRollerAntwortEreignis) => void): () => void {
    const h = (ev: Event) => fn((ev as CustomEvent<SkizzenRollerAntwortEreignis>).detail);
    window.addEventListener(EV_ANSWER, h);
    return () => window.removeEventListener(EV_ANSWER, h);
  }
}

export const skizzenRollerBruecke = new SkizzenRollerBruecke();
