export type FlightCategory = 'CACHE' | 'P2P' | 'WAKE' | 'SYNC';

export interface FlightLogEntry {
  ts: string;
  cat: FlightCategory;
  msg: string;
}

const STORAGE_KEY = 'matrixel_flight_recorder_v1';
const MAX_ENTRIES = 250;
let memBuffer: FlightLogEntry[] | null = null;
let guardsInstalled = false;

function ensureLoaded(): FlightLogEntry[] {
  if (memBuffer) return memBuffer;
  if (typeof window === 'undefined') {
    memBuffer = [];
    return memBuffer;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as FlightLogEntry[]) : [];
    memBuffer = Array.isArray(parsed) ? parsed.slice(-MAX_ENTRIES) : [];
  } catch {
    memBuffer = [];
  }
  return memBuffer;
}

export function logFlightEvent(cat: FlightCategory, msg: string): void {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  const entry: FlightLogEntry = { ts: `${hh}:${mm}:${ss}.${ms}`, cat, msg };
  const buf = ensureLoaded();
  buf.push(entry);
  if (buf.length > MAX_ENTRIES) buf.splice(0, buf.length - MAX_ENTRIES);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(buf));
    } catch {
      // ignore quota
    }
  }
}

export function getFlightLogEntries(): FlightLogEntry[] {
  return [...ensureLoaded()];
}

export function formatFlightLogText(): string {
  return ensureLoaded()
    .map((e) => `${e.ts} [${e.cat}] ${e.msg}`)
    .join('\n');
}

export function installGlobalFlightRecorder(): void {
  if (guardsInstalled || typeof window === 'undefined') return;
  guardsInstalled = true;
  (window as unknown as { __matrixelFlightLog?: () => string }).__matrixelFlightLog = formatFlightLogText;
  document.addEventListener('visibilitychange', () => {
    logFlightEvent('WAKE', `visibility=${document.visibilityState}`);
  });
  window.addEventListener('online', () => logFlightEvent('WAKE', 'network=online'));
  window.addEventListener('offline', () => logFlightEvent('WAKE', 'network=offline'));
}
