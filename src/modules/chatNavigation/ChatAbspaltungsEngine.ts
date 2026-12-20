import type { ChatMessage, Conversation, EngineProfile } from '../../types/chat';
import { streamChatCompletion } from '../../services/llmClient';
import { createDefaultMemory, ensureMessageIndices } from '../../services/memoryService';

export interface SchnellSchnittpunkt {
  id: string;
  label: string;
  beschreibung: string;
  startMessageId: string;
  behaltenAnzahl: number;
  abgeworfenAnzahl: number;
}

export interface KiSchnittpunktVorschlag {
  startMessageId: string;
  neuerTitel: string;
  begruendung: string;
  uebergabeNotiz: string;
  quelle: 'ki' | 'heuristik';
}

export interface ChatAbspaltungsBauParams {
  quellChat: Conversation;
  alleNachrichten: ChatMessage[];
  startMessageId: string;
  endMessageId?: string;
  neuerTitel?: string;
  uebergabeNotiz?: string;
}

export class ChatAbspaltungsEngine {
  public berechneSchnellSchnittpunkte(
    alleNachrichten: ChatMessage[],
    fokusMessageId?: string
  ): SchnellSchnittpunkt[] {
    const gesamt = alleNachrichten.length;
    if (gesamt === 0) return [];
    const liste: SchnellSchnittpunkt[] = [];
    const gesehen = new Set<string>();

    const fuegeHinzu = (id: string, label: string, beschreibung: string, idx: number) => {
      if (idx < 0 || idx >= gesamt) return;
      const msg = alleNachrichten[idx];
      if (!msg || gesehen.has(msg.id)) return;
      gesehen.add(msg.id);
      liste.push({
        id,
        label,
        beschreibung,
        startMessageId: msg.id,
        behaltenAnzahl: gesamt - idx,
        abgeworfenAnzahl: idx,
      });
    };

    if (fokusMessageId) {
      const fIdx = alleNachrichten.findIndex((m) => m.id === fokusMessageId);
      if (fIdx >= 0) {
        fuegeHinzu(
          'fokus',
          `📍 Gewählte Nachricht (#${fIdx + 1})`,
          'Exakt ab der angeklickten Nachricht alles übernehmen',
          fIdx
        );
      }
    }

    // 1. Ab heute Morgen (00:00 lokaler Kalendertag)
    const heuteStart = new Date();
    heuteStart.setHours(0, 0, 0, 0);
    const heuteMs = heuteStart.getTime();
    const heuteIdx = alleNachrichten.findIndex(
      (m) => (m.createdAt || 0) >= heuteMs && m.type !== 'system_notice'
    );
    if (heuteIdx > 0) {
      fuegeHinzu(
        'heute',
        `🌅 Ab heute Morgen (#${heuteIdx + 1})`,
        'Alle Nachrichten von heute mitnehmen, ältere Tage archiviert lassen',
        heuteIdx
      );
    }

    // 2. Nach der letzten größeren Arbeitspause (>= 90 Minuten)
    let pauseIdx = -1;
    for (let i = gesamt - 1; i > 0; i--) {
      const cur = alleNachrichten[i];
      const prev = alleNachrichten[i - 1];
      if (!cur || !prev) continue;
      const diffMin = ((cur.createdAt || 0) - (prev.createdAt || 0)) / 60000;
      if (diffMin >= 90 && cur.role === 'user') {
        pauseIdx = i;
        break;
      }
    }
    if (pauseIdx > 0) {
      fuegeHinzu(
        'pause',
        `⏱️ Nach letzter Pause (#${pauseIdx + 1})`,
        'Beginnt direkt nach der letzten längeren Gesprächspause (≥ 90 Min.)',
        pauseIdx
      );
    }

    // 3. Kompaktes Arbeitsfenster (~letzte 20 Nachrichten, beginnend bei einer User-Frage)
    if (gesamt > 24) {
      let ziel = Math.max(1, gesamt - 20);
      while (ziel < gesamt - 2 && alleNachrichten[ziel]?.role !== 'user') {
        ziel++;
      }
      fuegeHinzu(
        'kompakt-20',
        `⚡ Letzter Arbeitsblock (#${ziel + 1})`,
        'Kompakter frischer Arbeits-Chat mit den jüngsten ~20 Nachrichten',
        ziel
      );
    }

    return liste;
  }

  public schlageStandardTitelVor(quellTitel: string, ersteNachricht?: ChatMessage): string {
    const basis = (quellTitel || 'Chat').replace(/\s*\(Abspaltung.*?\)\s*$/i, '').trim();
    const roh = (ersteNachricht?.content || '').replace(/\s+/g, ' ').trim();
    if (roh.length >= 8) {
      const kurz = roh.replace(/^[\[\]A-Za-z0-9_.:•\-]+:\s*/, '').slice(0, 48).trim();
      if (kurz.length >= 6) {
        return `${basis} · ${kurz}`.slice(0, 110);
      }
    }
    const datum = new Date().toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit' });
    return `${basis} (Weiter ab ${datum})`.slice(0, 110);
  }

  public ermittleHeuristikVorschlag(
    alleNachrichten: ChatMessage[],
    quellTitel: string,
    fokusMessageId?: string
  ): KiSchnittpunktVorschlag {
    const punkte = this.berechneSchnellSchnittpunkte(alleNachrichten, fokusMessageId);
    const bevorzugt =
      punkte.find((p) => p.id === 'pause') ||
      punkte.find((p) => p.id === 'heute') ||
      punkte[0];
    const fallbackIdx = Math.max(0, alleNachrichten.length - Math.min(16, alleNachrichten.length));
    const startId = bevorzugt?.startMessageId || alleNachrichten[fallbackIdx]?.id || '';
    const startMsg = alleNachrichten.find((m) => m.id === startId);
    return {
      startMessageId: startId,
      neuerTitel: this.schlageStandardTitelVor(quellTitel, startMsg),
      begruendung: bevorzugt
        ? `Automatisch erkannter Themen-/Zeitblock: ${bevorzugt.beschreibung} (${bevorzugt.behaltenAnzahl} Nachrichten mitnehmen, ${bevorzugt.abgeworfenAnzahl} alte Nachrichten als Archiv zurücklassen).`
        : 'Kompakter Schnittpunkt über die jüngsten Nachrichten des aktuellen Themas.',
      uebergabeNotiz: '',
      quelle: 'heuristik',
    };
  }

  public async analysiereKiSchnittpunkt(params: {
    alleNachrichten: ChatMessage[];
    quellTitel: string;
    profile: EngineProfile;
    model: string;
    fokusMessageId?: string;
    signal: AbortSignal;
  }): Promise<KiSchnittpunktVorschlag> {
    const { alleNachrichten, quellTitel, profile, model, fokusMessageId, signal } = params;
    const heuristik = this.ermittleHeuristikVorschlag(alleNachrichten, quellTitel, fokusMessageId);
    if (alleNachrichten.length <= 4) return heuristik;

    // Wir geben der KI ein kompaktes Inhaltsverzeichnis der letzten ~75 Nachrichten (extrem token-sparend!)
    const fensterStart = Math.max(0, alleNachrichten.length - 75);
    const kandidaten = alleNachrichten
      .slice(fensterStart)
      .map((m, relIdx) => {
        const absNr = fensterStart + relIdx + 1;
        const rolle = m.type === 'system_notice' ? 'HINWEIS' : m.role === 'user' ? 'MENSCH' : 'KI';
        const zeit = m.createdAt
          ? new Date(m.createdAt).toLocaleString('de-AT', {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '';
        const text = (m.content || '')
          .replace(/<think>[\s\S]*?<\/think>/gi, '')
          .replace(/```[\s\S]*?```/g, '[Code/Log]')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 175);
        return `#${absNr} | id=${m.id} | ${zeit} | ${rolle}: ${text || '[Anhang/Bild]'}`;
      })
      .join('\n');

    const promptText = [
      `Gesprächstitel bisher: "${quellTitel}" (Gesamt: ${alleNachrichten.length} Nachrichten).`,
      'Aufgabe: Wir möchten diesen langen Chat sauber aufspalten, damit alter erledigter Ballast zurückbleibt, aber das AKTUELLE Arbeitsthema für Mensch & KI lückenlos verständlich in einen neuen Chat übernommen wird.',
      'Wähle aus der folgenden Liste die beste Start-Nachricht (bevorzugt eine MENSCH-Nachricht), ab der der aktuelle Themenblock sinnvoll beginnt.',
      'Antworte AUSSCHLIESSLICH mit einem validen JSON-Objekt ohne Markdown-Erklärung in exakt diesem Format:',
      '{"startMessageId":"EXAKTE_ID_AUS_LISTE","neuerTitel":"Kurzer prägnanter Titel für den neuen Arbeits-Chat","begruendung":"1-2 klare deutsche Sätze, warum genau ab dieser Nachricht geschnitten werden sollte","uebergabeNotiz":"2-3 kompakte Sätze mit wichtigem Vorwissen vor dem Schnittpunkt (optional)"}',
      '',
      'Nachrichten-Übersicht:',
      kandidaten,
    ].join('\n');

    const AnfrageMsg: ChatMessage = {
      id: `split-probe-${Date.now()}`,
      role: 'user',
      content: promptText,
      createdAt: Date.now(),
    };

    try {
      let antwort = '';
      await new Promise<void>((resolve, reject) => {
        void streamChatCompletion({
          profile,
          model,
          messages: [AnfrageMsg],
          allowArchiveAccess: false,
          disableProjectInspector: true,
          webSearchEnabled: false,
          localWebSearch: false,
          systemPrompt:
            'Du bist ein präziser Gesprächs-Architekt. Antworte ausschließlich mit einem einzelnen gültigen JSON-Objekt auf Deutsch.',
          thinkingLevel: 'MINIMAL',
          maxOutputTokens: 500,
          signal,
          callbacks: {
            onToken: (acc) => {
              antwort = acc;
            },
            onComplete: (finalText) => {
              antwort = finalText || antwort;
              resolve();
            },
            onError: (err) => reject(new Error(err)),
          },
        }).catch(reject);
      });

      const bereinigt = antwort
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      const firstBrace = bereinigt.indexOf('{');
      const lastBrace = bereinigt.lastIndexOf('}');
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        const parsed = JSON.parse(bereinigt.slice(firstBrace, lastBrace + 1)) as Partial<KiSchnittpunktVorschlag>;
        const gefundeneMsg = alleNachrichten.find((m) => m.id === parsed.startMessageId);
        if (gefundeneMsg) {
          return {
            startMessageId: gefundeneMsg.id,
            neuerTitel: (parsed.neuerTitel || this.schlageStandardTitelVor(quellTitel, gefundeneMsg)).trim().slice(0, 110),
            begruendung: (parsed.begruendung || 'Von der KI erkannter Beginn des aktuellen Themenblocks.').trim(),
            uebergabeNotiz: (parsed.uebergabeNotiz || '').trim(),
            quelle: 'ki',
          };
        }
      }
    } catch {
      // Offline oder Modell nicht erreichbar -> nahtloser Fallback auf Heuristik
    }

    return heuristik;
  }

  public baueAbgespaltenenChat(params: ChatAbspaltungsBauParams): Conversation | null {
    const { quellChat, alleNachrichten, startMessageId, endMessageId, neuerTitel, uebergabeNotiz } = params;
    const startIdx = alleNachrichten.findIndex((m) => m.id === startMessageId);
    if (startIdx === -1) return null;
    const rawEndIdx = endMessageId ? alleNachrichten.findIndex((m) => m.id === endMessageId) : -1;
    const endExclusive = rawEndIdx >= startIdx ? rawEndIdx + 1 : alleNachrichten.length;

    const ausschnitt = alleNachrichten.slice(startIdx, endExclusive);
    if (ausschnitt.length === 0) return null;

    const jetzt = Date.now();
    const neueChatId = `chat-split-${jetzt}-${Math.random().toString(36).slice(2, 6)}`;

    const geklonteNachrichten: ChatMessage[] = [];
    const notizText = (uebergabeNotiz || '').trim();
    if (notizText) {
      geklonteNachrichten.push({
        id: `n-split-${jetzt}-0`,
        role: 'assistant',
        type: 'system_notice',
        content: `✂️ Abgespalten aus „${quellChat.title}“ (ab Nachricht #${startIdx + 1} von ${alleNachrichten.length}) · Übergabe-Kontext: ${notizText}`,
        createdAt: Math.max(1, (ausschnitt[0]?.createdAt || jetzt) - 1),
      });
    }

    ausschnitt.forEach((m, i) => {
      const prefix = m.type === 'system_notice' ? 'n' : m.role === 'user' ? 'u' : 'a';
      geklonteNachrichten.push({
        ...m,
        msgIndex: undefined,
        id: `${prefix}-split-${jetzt}-${i + 1}-${Math.random().toString(36).slice(2, 5)}`,
        createdAt: m.createdAt || jetzt + i + 1,
      });
    });

    const finalerTitel =
      (neuerTitel || '').trim() || this.schlageStandardTitelVor(quellChat.title, ausschnitt[0]);

    // WICHTIG: memory bewusst undefined -> 0 alter Zwei-Ebenen-Gedächtnis-Ballast!
    // Globales Über-Gedächtnis (Ebene 3) & To-Do-Boards bleiben automatisch aktiv.
    return {
      id: neueChatId,
      title: finalerTitel.slice(0, 120),
      updatedAt: jetzt,
      profileId: quellChat.profileId,
      modelOverride: quellChat.modelOverride,
      workbenchLinked: quellChat.workbenchLinked,
      workbenchId: quellChat.workbenchId,
      workbenchSettings: quellChat.workbenchSettings
        ? JSON.parse(JSON.stringify(quellChat.workbenchSettings))
        : undefined,
      temperatureOverride: quellChat.temperatureOverride,
      numCtxOverride: quellChat.numCtxOverride,
      thinkingMode: quellChat.thinkingMode,
      memory: createDefaultMemory({
        enabled: quellChat.memory?.enabled ?? true,
        windowSize: quellChat.memory?.windowSize || 20,
        chunkSize: quellChat.memory?.chunkSize || 10,
        styleAndFacts: '',
        summaryBlocks: [],
        lastCompressedMsgIndex: 0,
      }),
      messageCount: geklonteNachrichten.length,
      pinned: false,
      archived: false,
      category: quellChat.category,
      messages: ensureMessageIndices(geklonteNachrichten, { preserveBaseOffset: false }),
    };
  }
}

export const defaultChatAbspaltungsEngine = new ChatAbspaltungsEngine();
