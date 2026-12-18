import type { ChatMessage } from '../../../types/chat';
import { formatConferenceParticipantTag } from '../../../constants/avatars';
import { getFirebaseAuthHeaders } from '../../../firebase';
import { isNativeApp } from '../../secureKeyStore';
import { stripLeadingAssistantPrefixes } from '../../../constants/avatars';

export function buildTextWithFileAttachments(
  msg: ChatMessage,
  extractedPdfTextMap?: Map<string, string>,
  includeConferenceTag = true
): string {
  const blocks: string[] = [];
  for (const a of msg?.attachments ?? []) {
    if (!a) continue;
    if (a.textContent !== undefined) {
      blocks.push(`\n\n[Datei: ${a.name || 'Anhang'}]\n\`\`\`\n${a.textContent}\n\`\`\``);
    } else if (a.mimeType === 'application/pdf' && extractedPdfTextMap?.has(a.id)) {
      const pdfText = extractedPdfTextMap.get(a.id) ?? '';
      if (pdfText.trim()) {
        blocks.push(`\n\n[PDF-Dokument: ${a.name || 'Dokument.pdf'}]\n${pdfText}`);
      }
    }
  }
  const safeContent = msg?.content ?? '';
  const rawContent =
    msg.role === 'assistant' ? stripLeadingAssistantPrefixes(safeContent) : safeContent;
  const body = blocks.length === 0 ? rawContent : `${rawContent}${blocks.join('')}`.trim();
  if (!includeConferenceTag) return body;
  const tag = formatConferenceParticipantTag(msg);
  if (!body.trim()) return `[${tag}]:`;
  return `[${tag}]: ${body}`;
}

export async function extractPdfTextsForMessages(
  messages: ChatMessage[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (isNativeApp()) {
    return map;
  }
  let authHeaders: Record<string, string> | null = null;
  for (const msg of messages) {
    for (const att of msg.attachments ?? []) {
      if (att.mimeType === 'application/pdf' && att.dataBase64 && !map.has(att.id)) {
        try {
          if (!authHeaders) {
            authHeaders = await getFirebaseAuthHeaders();
          }
          const res = await fetch('/api/pdf/extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({ dataBase64: att.dataBase64 }),
          });
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (res.ok && ct.includes('application/json')) {
            const data = (await res.json()) as { text?: string };
            if (data.text) {
              map.set(att.id, data.text);
            }
          }
        } catch {
          // Skip PDF extraction failure gracefully
        }
      }
    }
  }
  return map;
}

export const RECALL_CHAT_HISTORY_OPENAI_TOOL: Record<string, unknown> = {
  type: 'function',
  function: {
    name: 'recall_chat_history',
    description:
      'Lädt unkomprimierte Originalnachrichten und Original-Dateien aus dem älteren Chatverlauf ins Bewusstsein nach. Nutze dieses Tool immer dann, wenn der Nutzer nach Details, exaktem Wortlaut, älteren Blöcken („erster Block mit …“), den letzten N älteren Nachrichten oder Dateianhängen aus dem komprimierten Teil fragt.',
    parameters: {
      type: 'object',
      properties: {
        fromMsgIndex: {
          type: 'number',
          description: 'Start-Nachrichtennummer (Msg X) aus dem Logbuch.',
        },
        toMsgIndex: {
          type: 'number',
          description: 'End-Nachrichtennummer (Msg Y) aus dem Logbuch.',
        },
        lastCount: {
          type: 'number',
          description:
            'Anzahl der unmittelbar vor dem aktuellen Fenster liegenden älteren Originalnachrichten (1 bis 80), z. B. für „lies die letzten 35 Nachrichten“.',
        },
        filename: {
          type: 'string',
          description: 'Exakter oder teilweiser Dateiname eines älteren Anhangs.',
        },
        query: {
          type: 'string',
          description: 'Stichwort oder Suchanfrage für den älteren Originalverlauf.',
        },
      },
    },
  },
};

/**
 * OOP-Helfer für Dateianhänge & lokale PDF-Text-Extraktion für alle LLM-Provider.
 */
export class LlmAttachmentHelper {
  public buildTextWithAttachments(
    m: ChatMessage,
    pdfTextMap?: Map<string, string>,
    includeImagesNotice?: boolean
  ): string {
    return buildTextWithFileAttachments(m, pdfTextMap, includeImagesNotice);
  }

  public extractPdfTexts(messages: ChatMessage[]): Promise<Map<string, string>> {
    return extractPdfTextsForMessages(messages);
  }
}

export const defaultLlmAttachmentHelper = new LlmAttachmentHelper();
