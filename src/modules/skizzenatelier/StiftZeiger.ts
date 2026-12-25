import type { SkizzenModusId, SkizzenWerkzeug } from './SkizzenModelle';

export class StiftZeiger {
  private cache = new Map<string, string>();

  public ermittleCursor(
    werkzeug: SkizzenWerkzeug,
    farbe: string,
    staerke: number,
    schiebtBlatt: boolean,
    ueberAnklickbaremObjekt: boolean,
    modus: SkizzenModusId = 'philosoph'
  ): string {
    if (schiebtBlatt) return 'grabbing';
    if (werkzeug === 'crop') return 'crosshair';
    if (werkzeug === 'select') return ueberAnklickbaremObjekt ? 'pointer' : 'grab';
    if (ueberAnklickbaremObjekt && (werkzeug === 'text' || werkzeug === 'card' || werkzeug === 'stamp')) {
      return 'grab';
    }
    if (werkzeug === 'text') return 'text';

    const key = `${werkzeug}:${farbe}:${staerke}:${modus}`;
    const hit = this.cache.get(key);
    if (hit) return hit;

    let svg = '';
    let hot = 12;

    if (werkzeug === 'eraser') {
      const r = Math.max(8, Math.min(20, Math.round(staerke * 1.5)));
      const sz = r * 2 + 6;
      hot = Math.round(sz / 2);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}"><circle cx="${hot}" cy="${hot}" r="${r}" fill="rgba(255,255,255,0.5)" stroke="#334155" stroke-width="1.6"/></svg>`;
    } else if (modus === 'technik') {
      hot = 12;
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><line x1="12" y1="3" x2="12" y2="9" stroke="${farbe}" stroke-width="1.5"/><line x1="12" y1="15" x2="12" y2="21" stroke="${farbe}" stroke-width="1.5"/><line x1="3" y1="12" x2="9" y2="12" stroke="${farbe}" stroke-width="1.5"/><line x1="15" y1="12" x2="21" y2="12" stroke="${farbe}" stroke-width="1.5"/><circle cx="12" cy="12" r="2.6" fill="${farbe}"/></svg>`;
    } else {
      const r = modus === 'kind' ? Math.max(6, Math.min(11, staerke * 0.78)) : Math.max(3.5, Math.min(10, staerke * 0.65));
      const sz = 26;
      hot = 13;
      const ring = farbe.toLowerCase() === '#ffffff' ? '#0f172a' : '#ffffff';
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sz}" height="${sz}" viewBox="0 0 26 26"><circle cx="13" cy="13" r="${r + 1.6}" fill="${ring}" fill-opacity="0.95"/><circle cx="13" cy="13" r="${r}" fill="${farbe}"/></svg>`;
    }

    const encoded = `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") ${hot} ${hot}, auto`;
    this.cache.set(key, encoded);
    return encoded;
  }
}

export const stiftZeiger = new StiftZeiger();
