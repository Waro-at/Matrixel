import { ueberGedaechtnisDbClient } from './UeberGedaechtnisDbClient';

export interface KiMemoryDbBefehl {
  type: 'upsert_card' | 'delete_card';
  id: string;
  titel?: string;
  kategorie?: 'sicherung' | 'architektur' | 'build' | 'raspberry' | 'bauteile' | 'notiz';
  kurzEssenz?: string;
  inhalt?: string;
  immerImPrompt?: boolean;
}

export function baueKiSchreibAnleitungFuerMemoryDb(): string {
  return [
    '[KI-SCHREIB-ZUGRIFF AUF ÜBER-GEDÄCHTNIS WISSENS-DB:]',
    'Wenn wichtige neue System-Fakten, Pfade, Sicherungs-/Build-/Raspberry-Rezepte oder Architektur-Beschlüsse dauerhaft festgehalten werden sollen (oder der Nutzer dich darum bittet), hänge am Ende deiner Antwort pro Karte genau eine Zeile in diesem Format an (🔒-gesperrte Karten können von der KI nicht überschrieben werden):',
    '<memory_db_action>{"type":"upsert_card","id":"kurze-kebab-id","titel":"🍓 Kurzer Titel","kategorie":"architektur","kurzEssenz":"1-Zeilen-Faktenkern für Token-Spar-Index","inhalt":"Ausführliche Details, Pfade & Befehle"}</memory_db_action>',
  ].join('\n');
}

export function wendeKiMemoryDbAktionenAn(rawText: string): {
  cleanedText: string;
  appliedCount: number;
} {
  if (!rawText || !/<memory_db_action>/i.test(rawText)) {
    return { cleanedText: rawText, appliedCount: 0 };
  }

  let appliedCount = 0;
  const befehle: KiMemoryDbBefehl[] = [];

  const cleaned = rawText.replace(
    /^\s*<memory_db_action>\s*(\{[^\n]*?\})\s*<\/memory_db_action>\s*$/gim,
    (_full, jsonPart: string) => {
      try {
        const parsed = JSON.parse(jsonPart) as KiMemoryDbBefehl;
        if (parsed && typeof parsed.id === 'string' && parsed.id.trim()) {
          befehle.push(parsed);
          appliedCount += 1;
        }
      } catch (err) {
        console.warn('Fehler beim Lesen von <memory_db_action>:', err);
      }
      return '';
    }
  );

  if (befehle.length > 0 && typeof window !== 'undefined') {
    void (async () => {
      for (const cmd of befehle) {
        try {
          if (cmd.type === 'delete_card') {
            const basis = ueberGedaechtnisDbClient.gibBasisUrl();
            await fetch(`${basis}/api/memory-db/card/${encodeURIComponent(cmd.id)}`, {
              method: 'DELETE',
            });
          } else {
            const basis = ueberGedaechtnisDbClient.gibBasisUrl();
            await fetch(`${basis}/api/memory-db/card`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: cmd.id,
                titel: cmd.titel || cmd.id,
                kategorie: cmd.kategorie || 'notiz',
                kurzEssenz: cmd.kurzEssenz || '',
                inhalt: cmd.inhalt || '',
                immerImPrompt: cmd.immerImPrompt !== false,
                allowLockedEdit: false,
              }),
            });
          }
        } catch {}
      }
      await ueberGedaechtnisDbClient.aktualisiereVomServer();
    })();
  }

  return {
    cleanedText: cleaned.replace(/\n{3,}/g, '\n\n').trim(),
    appliedCount,
  };
}
