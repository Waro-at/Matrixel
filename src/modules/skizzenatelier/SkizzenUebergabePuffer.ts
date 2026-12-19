/**
 * OOP-Übergabepuffer für Bilder/Ausschnitte ans Skizzenatelier.
 * Verhindert Race-Conditions auf Tablets & PCs, wenn das Skizzenatelier beim
 * Klick auf "Ins Skizzenbrett" erst gemountet werden muss.
 */
export class SkizzenUebergabePuffer {
  private wartendeDatei: Blob | File | null = null;
  private readonly zuhoerer = new Set<(datei: Blob | File) => void>();

  /**
   * Übergibt eine Bilddatei sicher ans Skizzenatelier:
   * - Ist die Bühne schon offen, empfängt sie das Bild sofort.
   * - Muss die Bühne erst mounten, holt sie das Bild beim Start garantiert ab.
   */
  public uebergibBildAnsSkizzenbrett(datei: Blob | File, erzwingeOeffnen = true): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('matrixel:open-backdrop-stage', {
          detail: { stage: 'whiteboard', forceOpen: erzwingeOeffnen },
        })
      );
    }
    if (this.zuhoerer.size > 0) {
      this.wartendeDatei = null;
      for (const fn of this.zuhoerer) {
        try {
          fn(datei);
        } catch (err) {
          console.warn('[SkizzenUebergabePuffer] Fehler beim Direkt-Empfang:', err);
        }
      }
      return;
    }
    this.wartendeDatei = datei;
  }

  public abonniereUndHoleWartendeDatei(empfaenger: (datei: Blob | File) => void): () => void {
    this.zuhoerer.add(empfaenger);
    if (this.wartendeDatei) {
      const pending = this.wartendeDatei;
      this.wartendeDatei = null;
      queueMicrotask(() => {
        try {
          empfaenger(pending);
        } catch (err) {
          console.warn('[SkizzenUebergabePuffer] Fehler beim Abholen:', err);
        }
      });
    }
    return () => {
      this.zuhoerer.delete(empfaenger);
    };
  }
}

export const skizzenUebergabePuffer = new SkizzenUebergabePuffer();
