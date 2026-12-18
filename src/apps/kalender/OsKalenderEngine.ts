import { defaultOsUniversalTrashClient } from '../../core/os/trash/OsUniversalTrashClient';
import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import {
  loadNotesTodoCategories,
  subscribeNotesTodoChanges,
} from '../../services/notesTodoStorage';

export type KalenderBereich = 'shared' | 'user';
export type KalenderFarbe = 'accent' | 'emerald' | 'amber' | 'rose' | 'sky';

export interface KalenderTermin {
  id: string;
  /** Lokales Datum im Format YYYY-MM-DD */
  dateIso: string;
  /** Optionale Uhrzeit HH:MM */
  timeStr?: string;
  title: string;
  scope: KalenderBereich;
  yearly?: boolean;
  color?: KalenderFarbe;
  createdBy?: string;
  updatedAt: number;
}

export interface KalenderTagesEintrag {
  id: string;
  kind: 'holiday' | 'event' | 'todo';
  title: string;
  subtitle?: string;
  timeStr?: string;
  scope?: KalenderBereich;
  yearly?: boolean;
  done?: boolean;
  emoji?: string;
  color: KalenderFarbe;
  rawEvent?: KalenderTermin;
}

const SHARED_CALENDAR_KEY = 'matrixel.calendar.shared.v1';
const USER_CALENDAR_KEY = 'matrixel.calendar.user.v1';

export function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, days: number): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

/** Gauß/Meeus-Osterformel für bewegliche Feiertage (AT/DE) ohne externe Bibliothek */
function berechneOstersonntag(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

export class OsKalenderEngine {
  public constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("matrixel:restore-trashed-calendar-event", (ev: Event) => {
        const detail = (ev as CustomEvent<{ event?: KalenderTermin }>).detail;
        if (detail?.event) {
          this.stelleTerminWiederHer(detail.event);
        }
      });
    }
  }
  private feiertagsCache = new Map<string, Map<string, { title: string; emoji: string }>>();

  public abonniere(listener: () => void): () => void {
    const unsubShared = defaultOsZustandsClient.abonniereSchluessel(
      'shared',
      SHARED_CALENDAR_KEY,
      listener
    );
    const unsubUser = defaultOsZustandsClient.abonniereSchluessel(
      'user',
      USER_CALENDAR_KEY,
      listener
    );
    const unsubTodos = subscribeNotesTodoChanges(() => listener());
    return () => {
      unsubShared();
      unsubUser();
      unsubTodos();
    };
  }

  public gibFeiertageFuerJahr(
    year: number,
    isEn: boolean
  ): Map<string, { title: string; emoji: string }> {
    const cacheKey = `${year}-${isEn ? 'en' : 'de'}`;
    const cached = this.feiertagsCache.get(cacheKey);
    if (cached) return cached;

    const map = new Map<string, { title: string; emoji: string }>();
    const easter = berechneOstersonntag(year);

    const fixed: Array<[string, string, string, string]> = [
      [`${year}-01-01`, '✨', 'Neujahr', "New Year's Day"],
      [`${year}-01-06`, '👑', 'Heilige Drei Könige', 'Epiphany'],
      [`${year}-05-01`, '🌿', 'Staatsfeiertag / Tag der Arbeit', 'Labour Day'],
      [`${year}-08-15`, '🌻', 'Mariä Himmelfahrt', 'Assumption Day'],
      [`${year}-10-26`, '🇦🇹', 'Nationalfeiertag', 'Austrian National Day'],
      [`${year}-11-01`, '🕯️', 'Allerheiligen', "All Saints' Day"],
      [`${year}-12-08`, '❄️', 'Mariä Empfängnis', 'Immaculate Conception'],
      [`${year}-12-24`, '🎄', 'Heiligabend', 'Christmas Eve'],
      [`${year}-12-25`, '⭐', 'Christtag (1. Weihnachtstag)', 'Christmas Day'],
      [`${year}-12-26`, '🌟', 'Stefanitag (2. Weihnachtstag)', "St. Stephen's Day"],
      [`${year}-12-31`, '🎆', 'Silvester', "New Year's Eve"],
    ];

    for (const [iso, emoji, deTitle, enTitle] of fixed) {
      map.set(iso, { emoji, title: isEn ? enTitle : deTitle });
    }

    const movable: Array<[Date, string, string, string]> = [
      [easter, '🐣', 'Ostersonntag', 'Easter Sunday'],
      [addDays(easter, 1), '🐰', 'Ostermontag', 'Easter Monday'],
      [addDays(easter, 39), '🌤️', 'Christi Himmelfahrt', 'Ascension Day'],
      [addDays(easter, 50), '🕊️', 'Pfingstmontag', 'Whit Monday'],
      [addDays(easter, 60), '🌾', 'Fronleichnam', 'Corpus Christi'],
    ];

    for (const [dt, emoji, deTitle, enTitle] of movable) {
      map.set(formatLocalIsoDate(dt), { emoji, title: isEn ? enTitle : deTitle });
    }

    this.feiertagsCache.set(cacheKey, map);
    return map;
  }

  private leseBereichTermine(scope: KalenderBereich): KalenderTermin[] {
    const key = scope === 'shared' ? SHARED_CALENDAR_KEY : USER_CALENDAR_KEY;
    const paket = defaultOsZustandsClient.leseSynchron<KalenderTermin[]>(scope, key);
    return Array.isArray(paket?.data) ? paket.data : [];
  }

  public gibAlleTermine(): KalenderTermin[] {
    return [
      ...this.leseBereichTermine('shared'),
      ...this.leseBereichTermine('user'),
    ];
  }

  public fuegeTerminHinzu(eingabe: {
    dateIso: string;
    timeStr?: string;
    title: string;
    scope: KalenderBereich;
    yearly?: boolean;
    color?: KalenderFarbe;
  }): KalenderTermin {
    const cleanTitle = eingabe.title.trim();
    const neu: KalenderTermin = {
      id: `cal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      dateIso: eingabe.dateIso,
      timeStr: eingabe.timeStr?.trim() || undefined,
      title: cleanTitle,
      scope: eingabe.scope,
      yearly: Boolean(eingabe.yearly),
      color: eingabe.color || (eingabe.scope === 'shared' ? 'amber' : 'sky'),
      createdBy: defaultOsZustandsClient.gibAktiveBenutzerId(),
      updatedAt: Date.now(),
    };
    const key = eingabe.scope === 'shared' ? SHARED_CALENDAR_KEY : USER_CALENDAR_KEY;
    const aktuell = this.leseBereichTermine(eingabe.scope);
    defaultOsZustandsClient.schreibe(eingabe.scope, key, [...aktuell, neu]);
    return neu;
  }

  public stelleTerminWiederHer(termin: KalenderTermin): void {
    const scope: KalenderBereich = termin.scope === "user" ? "user" : "shared";
    const key = scope === "shared" ? SHARED_CALENDAR_KEY : USER_CALENDAR_KEY;
    const aktuell = this.leseBereichTermine(scope);
    if (aktuell.some((e) => e.id === termin.id)) return;
    defaultOsZustandsClient.schreibe(scope, key, [...aktuell, { ...termin, updatedAt: Date.now() }]);
  }

  public loescheTermin(id: string, scope: KalenderBereich): void {
    const key = scope === 'shared' ? SHARED_CALENDAR_KEY : USER_CALENDAR_KEY;
    const aktuell = this.leseBereichTermine(scope);
    const zuLoeschen = aktuell.find((e) => e.id === id);
    if (zuLoeschen) {
      void defaultOsUniversalTrashClient.legeKalenderTerminInPapierkorb(zuLoeschen);
    }
    const gefiltert = aktuell.filter((e) => e.id !== id);
    defaultOsZustandsClient.schreibe(scope, key, gefiltert);
  }

  public gibEintraegeFuerTag(dateIso: string, isEn = false): KalenderTagesEintrag[] {
    const result: KalenderTagesEintrag[] = [];
    const year = Number(dateIso.slice(0, 4)) || new Date().getFullYear();
    const monthDay = dateIso.slice(5); // MM-DD

    const holiday = this.gibFeiertageFuerJahr(year, isEn).get(dateIso);
    if (holiday) {
      result.push({
        id: `hol_${dateIso}`,
        kind: 'holiday',
        title: holiday.title,
        emoji: holiday.emoji,
        color: 'rose',
      });
    }

    for (const ev of this.gibAlleTermine()) {
      const passtExakt = ev.dateIso === dateIso;
      const passtJaehrlich = Boolean(ev.yearly) && ev.dateIso.slice(5) === monthDay;
      if (passtExakt || passtJaehrlich) {
        result.push({
          id: ev.id,
          kind: 'event',
          title: ev.title,
          timeStr: ev.timeStr,
          scope: ev.scope,
          yearly: ev.yearly,
          emoji: ev.yearly ? '🎂' : ev.scope === 'shared' ? '🏠' : '👤',
          color: ev.color || (ev.scope === 'shared' ? 'amber' : 'sky'),
          rawEvent: ev,
        });
      }
    }

    const categories = loadNotesTodoCategories();
    for (const cat of categories) {
      for (const todo of cat.todos) {
        if (!todo.dueAt) continue;
        const dueDate = new Date(todo.dueAt);
        if (formatLocalIsoDate(dueDate) !== dateIso) continue;
        const hh = String(dueDate.getHours()).padStart(2, '0');
        const mm = String(dueDate.getMinutes()).padStart(2, '0');
        result.push({
          id: `todo_${todo.id}`,
          kind: 'todo',
          title: todo.text,
          subtitle: `${cat.icon} ${cat.name}`,
          timeStr: `${hh}:${mm}`,
          done: todo.done,
          emoji: todo.done ? '✅' : '☑️',
          color: 'emerald',
        });
      }
    }

    result.sort((a, b) => {
      if (a.kind === 'holiday' && b.kind !== 'holiday') return -1;
      if (b.kind === 'holiday' && a.kind !== 'holiday') return 1;
      return (a.timeStr || '99:99').localeCompare(b.timeStr || '99:99');
    });

    return result;
  }
}

export const defaultOsKalenderEngine = new OsKalenderEngine();
