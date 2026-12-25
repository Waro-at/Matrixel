import type { NotesTodoCategory } from '../notesTodoStorage';

export interface BoardActionReceiptPayload {
  id: string;
  count: number;
  summary: string;
  categoryNames: string[];
  ts: number;
}

interface StoredReceiptSnapshot {
  payload: BoardActionReceiptPayload;
  previousCategoriesJson: string;
  undone: boolean;
}

/**
 * Schlanker OOP-Quittungs- & Undo-Speicher für KI-<board_action>-Änderungen
 * sowie kompakter WebP-Bildkompressor für To-Do-Screenshot-Anhänge.
 */
export class NotesBoardActionReceiptBus {
  private readonly snapshots = new Map<string, StoredReceiptSnapshot>();
  private readonly listeners = new Set<() => void>();
  private readonly maxSnapshots = 40;

  public registerSnapshot(
    previousCategories: NotesTodoCategory[],
    appliedCount: number,
    summaries: string[],
    categoryNames: string[]
  ): BoardActionReceiptPayload {
    const id = `brd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const uniqueCats = Array.from(new Set(categoryNames.filter(Boolean)));
    const summary =
      summaries.length === 1
        ? summaries[0]
        : `${appliedCount} Einträge aktualisiert${uniqueCats.length > 0 ? ` (${uniqueCats.join(', ')})` : ''}`;
    const payload: BoardActionReceiptPayload = {
      id,
      count: appliedCount,
      summary,
      categoryNames: uniqueCats,
      ts: Date.now(),
    };
    this.snapshots.set(id, {
      payload,
      previousCategoriesJson: JSON.stringify(previousCategories),
      undone: false,
    });
    if (this.snapshots.size > this.maxSnapshots) {
      const oldestKey = this.snapshots.keys().next().value;
      if (oldestKey) this.snapshots.delete(oldestKey);
    }
    this.notify();
    return payload;
  }

  public canUndo(receiptId: string): boolean {
    const snap = this.snapshots.get(receiptId);
    return Boolean(snap && !snap.undone);
  }

  public isUndone(receiptId: string): boolean {
    return Boolean(this.snapshots.get(receiptId)?.undone);
  }

  public consumeUndoCategories(receiptId: string): NotesTodoCategory[] | null {
    const snap = this.snapshots.get(receiptId);
    if (!snap || snap.undone) return null;
    try {
      const parsed = JSON.parse(snap.previousCategoriesJson) as NotesTodoCategory[];
      snap.undone = true;
      this.notify();
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Listener-Schutz
      }
    }
  }

  public static serializeReceiptTag(payload: BoardActionReceiptPayload): string {
    return `<board_receipt>${JSON.stringify(payload)}</board_receipt>`;
  }

  public static isLikelyImageFile(file: File | Blob): boolean {
    if (file.type && file.type.startsWith('image/')) return true;
    const name = 'name' in file && typeof file.name === 'string' ? file.name.toLowerCase() : '';
    return /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(name);
  }

  public static async compressImageFileToWebpDataUrl(
    file: Blob,
    maxEdgePx = 960,
    quality = 0.78
  ): Promise<string> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden'));
      reader.readAsDataURL(file);
    });

    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      return dataUrl;
    }

    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width || 1;
        const h = img.naturalHeight || img.height || 1;
        const scale = Math.min(1, maxEdgePx / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const webp = canvas.toDataURL('image/webp', quality);
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }
}

export const defaultNotesBoardActionReceiptBus = new NotesBoardActionReceiptBus();
