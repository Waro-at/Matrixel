export class ChatSendScrollLotse {
  private programmaticGuardUntil = 0;
  private programmaticWriteUntil = 0;
  private userDetached = false;
  private stageActive = false;
  private stageBudgetPx = 0;
  private lastScrollTop = 0;
  private touchStartY: number | null = null;
  private rafHandle: number | null = null;
  private answerObserver: ResizeObserver | null = null;
  private observedEl: HTMLElement | null = null;

  public beimChatWechsel(container: HTMLElement | null, spacerEl: HTMLElement | null): void {
    this.brichObserverAb();
    this.stageActive = false;
    this.stageBudgetPx = 0;
    this.userDetached = false;
    this.aktiviereSendeFokus(450);
    if (spacerEl) spacerEl.style.height = '32px';
    this.scrolleAnsEnde(container, spacerEl, 'auto');
  }

  public beimSendenStarten(container: HTMLElement | null, spacerEl: HTMLElement | null): void {
    this.userDetached = false;
    this.stageActive = true;
    const viewH = container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight * 0.75 : 640);
    this.stageBudgetPx = Math.max(260, Math.round(viewH * 0.68));
    this.aktiviereSendeFokus(900);
    if (spacerEl) {
      spacerEl.style.height = `${this.stageBudgetPx}px`;
    }
    this.scrolleAnsEnde(container, spacerEl, 'smooth');
  }

  public synchronisiereAntwortWachstum(
    container: HTMLElement | null,
    spacerEl: HTMLElement | null,
    lastAssistantMsgId: string | null,
    isGenerating: boolean
  ): void {
    if (!container || !spacerEl) return;

    const assistantEl = lastAssistantMsgId
      ? (container.querySelector(`[data-mx-msg-id="${CSS.escape(lastAssistantMsgId)}"]`) as HTMLElement | null)
      : null;

    this.verbindeResizeObserver(assistantEl, () => {
      this.aktualisiereSpacerUndPosition(container, spacerEl, assistantEl, isGenerating);
    });

    this.aktualisiereSpacerUndPosition(container, spacerEl, assistantEl, isGenerating);
  }

  private aktualisiereSpacerUndPosition(
    container: HTMLElement,
    spacerEl: HTMLElement,
    assistantEl: HTMLElement | null,
    isGenerating: boolean
  ): void {
    if (this.stageActive) {
      const viewH = container.clientHeight || 640;
      if (this.stageBudgetPx < 220) {
        this.stageBudgetPx = Math.max(260, Math.round(viewH * 0.68));
      }
      const answerH = assistantEl ? assistantEl.offsetHeight : 0;
      const minComfortPad = isGenerating ? 88 : 48;
      const nextSpacer = Math.max(minComfortPad, this.stageBudgetPx - answerH);
      const nextPx = `${nextSpacer}px`;
      if (spacerEl.style.height !== nextPx) {
        spacerEl.style.height = nextPx;
      }
    }

    if (this.userDetached) return;

    if (this.istInSendeFokus()) {
      const targetTop = Math.max(0, container.scrollHeight - container.clientHeight);
      if (Math.abs(targetTop - container.scrollTop) > 12) {
        this.programmaticWriteUntil = Date.now() + 180;
        container.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
      return;
    }

    if (isGenerating) {
      const targetTop = Math.max(0, container.scrollHeight - container.clientHeight);
      if (targetTop - container.scrollTop > 2) {
        this.programmaticWriteUntil = Date.now() + 120;
        container.scrollTop = targetTop;
        this.lastScrollTop = container.scrollTop;
      }
    }
  }

  public aktiviereSendeFokus(dauerMs = 800): void {
    this.programmaticGuardUntil = Date.now() + dauerMs;
    this.programmaticWriteUntil = Date.now() + dauerMs;
  }

  public istInSendeFokus(): boolean {
    return Date.now() < this.programmaticGuardUntil;
  }

  public brichFokusDurchNutzerAb(): void {
    this.userDetached = true;
    this.programmaticGuardUntil = 0;
    this.programmaticWriteUntil = 0;
    if (this.rafHandle !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
  }

  public merkeTouchStart(clientY: number): void {
    this.touchStartY = clientY;
  }

  public pruefeTouchMove(clientY: number): boolean {
    if (this.touchStartY === null) return false;
    if (clientY - this.touchStartY > 8) {
      this.brichFokusDurchNutzerAb();
      return true;
    }
    return false;
  }

  public scrolleAnsEnde(
    container: HTMLElement | null,
    endMarker: HTMLElement | null,
    behavior: ScrollBehavior = 'auto'
  ): void {
    this.userDetached = false;
    const apply = (b: ScrollBehavior) => {
      this.programmaticWriteUntil = Date.now() + (b === 'smooth' ? 700 : 140);
      if (!container) {
        endMarker?.scrollIntoView({ behavior: b, block: 'end' });
        return;
      }
      const targetTop = Math.max(0, container.scrollHeight - container.clientHeight);
      if (b === 'smooth') {
        container.scrollTo({ top: targetTop, behavior: 'smooth' });
      } else {
        container.scrollTop = targetTop;
        this.lastScrollTop = container.scrollTop;
      }
    };

    apply(behavior);
    if (typeof window === 'undefined') return;
    if (this.rafHandle !== null) window.cancelAnimationFrame(this.rafHandle);
    this.rafHandle = window.requestAnimationFrame(() => {
      this.rafHandle = window.requestAnimationFrame(() => {
        this.rafHandle = null;
        if (this.userDetached) return;
        apply(behavior);
      });
    });
  }

  public verarbeiteContainerScroll(container: HTMLElement, isGenerating: boolean): boolean {
    const currentTop = container.scrollTop;
    const abstandUnten = container.scrollHeight - currentTop - container.clientHeight;

    if (
      Date.now() > this.programmaticWriteUntil &&
      currentTop < this.lastScrollTop - 8 &&
      abstandUnten > 120
    ) {
      this.userDetached = true;
      this.programmaticGuardUntil = 0;
    }
    this.lastScrollTop = currentTop;

    if (this.istInSendeFokus()) return true;

    if (abstandUnten < 72) {
      this.userDetached = false;
      return true;
    }
    if (this.userDetached) return false;
    return abstandUnten < (isGenerating ? 220 : 140);
  }

  private verbindeResizeObserver(el: HTMLElement | null, onResize: () => void): void {
    if (this.observedEl === el) return;
    this.brichObserverAb();
    if (!el || typeof ResizeObserver === 'undefined') return;
    this.observedEl = el;
    this.answerObserver = new ResizeObserver(() => onResize());
    this.answerObserver.observe(el);
  }

  public brichObserverAb(): void {
    this.answerObserver?.disconnect();
    this.answerObserver = null;
    this.observedEl = null;
  }
}

export const defaultChatSendScrollLotse = new ChatSendScrollLotse();
