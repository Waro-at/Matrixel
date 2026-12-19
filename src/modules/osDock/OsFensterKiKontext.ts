export const MATRIXEL_WINDOW_TO_CHAT_EVENT = 'matrixel:osdock-window-to-chat';

export interface IOsFensterKiKontext {
  appId: string;
  titel: string;
  icon?: string;
  kiGesperrt: boolean;
  sperrGrund?: string;
  zusammenfassung: string;
}

/**
 * Universeller OOP-Sammler für das Ziehen beliebiger Matrixel-Fenster aufs 💬 Chat-Icon.
 * Prüft strikt das 🔒 KI-Schloss (DOM-Attribute, private Pfade & App-Metadaten)
 * und übergibt nur freigegebene Inhalte an den Chat.
 */
export class OsFensterKiKontextSammler {
  public findePanelDomElement(appId: string): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    const all = document.querySelectorAll<HTMLElement>('[data-mx-osdock-panel-id]');
    for (const el of Array.from(all)) {
      if (el.getAttribute('data-mx-osdock-panel-id') === appId) {
        return el;
      }
    }
    return null;
  }

  public pruefeDomKiSchloss(root: HTMLElement | null): { gesperrt: boolean; grund?: string } {
    if (!root) return { gesperrt: false };
    if (
      root.getAttribute('data-mx-ki-locked') === 'true' ||
      root.querySelector('[data-mx-ki-locked="true"]')
    ) {
      return {
        gesperrt: true,
        grund: 'In diesem Fenster ist das 🔒 KI-Schloss aktiv.',
      };
    }
    const textSample = (root.innerText || '').slice(0, 600);
    if (/🔒\s*(Privat|KI-Schloss\s*aktiv|KI\s*gesperrt)/i.test(textSample)) {
      return {
        gesperrt: true,
        grund: 'Privater Bereich mit aktivem 🔒 KI-Schloss erkannt.',
      };
    }
    return { gesperrt: false };
  }

  public sammleAusDom(params: {
    appId: string;
    titel: string;
    icon?: string;
    domRoot?: HTMLElement | null;
  }): IOsFensterKiKontext {
    const root = params.domRoot ?? this.findePanelDomElement(params.appId);
    const schloss = this.pruefeDomKiSchloss(root);
    if (schloss.gesperrt) {
      return {
        appId: params.appId,
        titel: params.titel,
        icon: params.icon,
        kiGesperrt: true,
        sperrGrund: schloss.grund,
        zusammenfassung: '',
      };
    }

    if (!root) {
      return {
        appId: params.appId,
        titel: params.titel,
        icon: params.icon,
        kiGesperrt: false,
        zusammenfassung: `Geöffnetes Fenster „${params.titel}“.`,
      };
    }

    const teile: string[] = [];

    // Freigegebene Texteingaben (NIEMALS Passwort-Felder!)
    const inputs = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'textarea, input[type="text"], input[type="search"], input[type="url"], input:not([type])'
    );
    for (const inp of Array.from(inputs)) {
      if (inp.closest('[data-mx-ki-locked="true"]')) continue;
      const val = (inp.value || '').trim();
      if (val.length > 0) {
        const label =
          inp.getAttribute('aria-label') ||
          inp.getAttribute('placeholder') ||
          'Eingabe';
        teile.push(`• ${label}: ${val.slice(0, 600)}`);
      }
    }

    const clone = root.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll('script, style, svg, [data-mx-osdock-nodrag="true"], [data-mx-ki-locked="true"]')
      .forEach((n) => n.remove());
    const rawLines = (clone.innerText || '')
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length > 1);

    const dedup: string[] = [];
    for (const line of rawLines) {
      if (dedup[dedup.length - 1] !== line) {
        dedup.push(line);
      }
      if (dedup.join('\n').length > 1500) break;
    }

    if (dedup.length > 0) {
      teile.push(dedup.join('\n').slice(0, 1500));
    }

    return {
      appId: params.appId,
      titel: params.titel,
      icon: params.icon,
      kiGesperrt: false,
      zusammenfassung:
        teile.join('\n').trim() || `Geöffnetes Fenster „${params.titel}“.`,
    };
  }

  public formatiereFuerChatEingabe(kontext: IOsFensterKiKontext): string {
    const symbol = kontext.icon || '🪟';
    if (kontext.kiGesperrt) {
      return `🔒 **KI-Schloss aktiv im Fenster „${kontext.titel}“** — ${
        kontext.sperrGrund || 'Geschützte Inhalte wurden nicht an die KI übergeben.'
      }\n\nMeine allgemeine Frage zu „${kontext.titel}“: `;
    }
    const zitat = kontext.zusammenfassung
      .split('\n')
      .slice(0, 28)
      .map((z) => `> ${z}`)
      .join('\n');
    return `${symbol} **Fenster „${kontext.titel}“ in den Chat gezogen:**\n${zitat}\n\nMein Anliegen dazu: `;
  }

  public uebergibAnChat(kontext: IOsFensterKiKontext): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent<IOsFensterKiKontext>(MATRIXEL_WINDOW_TO_CHAT_EVENT, {
        detail: kontext,
      })
    );
  }
}

export const defaultOsFensterKiKontextSammler = new OsFensterKiKontextSammler();
