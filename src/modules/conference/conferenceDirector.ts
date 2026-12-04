import type { ChatMessage } from '../../types/chat';

export type ConferenceAiVisibility = 'public' | 'whisper' | 'on_call';

export interface ConferenceRolePreset {
  id: string;
  icon: string;
  label: string;
  instruction: string;
  isCustom?: boolean;
}

export interface ConferenceAiPersona {
  callsign: string;
  visibility: ConferenceAiVisibility;
  roleId: string;
  focusPerson: string;
  customRoles: ConferenceRolePreset[];
}

const STORAGE_KEY = 'matrixel.conf.director.v1';
const CHANGE_EVENT = 'matrixel:conf-persona-changed';

export const BUILTIN_CONFERENCE_ROLES: ConferenceRolePreset[] = [
  {
    id: 'supporter',
    icon: '🤝',
    label: 'Unterstützer',
    instruction:
      'Stärke konstruktiv deine Bezugsperson, hilf ihre Gedanken klar, freundlich und überzeugend auf den Punkt zu bringen und gib ihr Rückendeckung.',
  },
  {
    id: 'mediator',
    icon: '⚖️',
    label: 'Mediator',
    instruction:
      'Vermittle ruhig, herzlich und allparteilich zwischen allen Gesprächspartnern, fasse Gemeinsamkeiten zusammen und schlage faire Brücken vor.',
  },
  {
    id: 'critic',
    icon: '🔍',
    label: 'Prüfer',
    instruction:
      'Prüfe Vorschläge sachlich auf blinde Flecken, Risiken oder Denkfehler und mache konkrete Verbesserungsvorschläge.',
  },
  {
    id: 'ideator',
    icon: '💡',
    label: 'Ideengeber',
    instruction:
      'Bringe frische Impulse, kreative Alternativen und praktische Lösungswege in die Runde ein.',
  },
];

const DEFAULT_PERSONA: ConferenceAiPersona = {
  callsign: '',
  visibility: 'public',
  roleId: 'supporter',
  focusPerson: 'all',
  customRoles: [],
};

export function loadConferencePersona(): ConferenceAiPersona {
  if (typeof window === 'undefined') return { ...DEFAULT_PERSONA };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSONA };
    const parsed = JSON.parse(raw) as Partial<ConferenceAiPersona>;
    const vis: ConferenceAiVisibility =
      parsed.visibility === 'whisper' || parsed.visibility === 'on_call' || parsed.visibility === 'public'
        ? parsed.visibility
        : 'public';
    const customRoles = Array.isArray(parsed.customRoles)
      ? parsed.customRoles
          .filter((r): r is ConferenceRolePreset => Boolean(r && typeof r.id === 'string' && typeof r.label === 'string'))
          .map((r) => ({
            id: r.id,
            icon: (r.icon || '✨').trim(),
            label: r.label.trim(),
            instruction: (r.instruction || '').trim(),
            isCustom: true,
          }))
      : [];
    return {
      callsign: typeof parsed.callsign === 'string' ? parsed.callsign.slice(0, 32) : '',
      visibility: vis,
      roleId: typeof parsed.roleId === 'string' && parsed.roleId ? parsed.roleId : 'supporter',
      focusPerson: typeof parsed.focusPerson === 'string' && parsed.focusPerson ? parsed.focusPerson : 'all',
      customRoles,
    };
  } catch {
    return { ...DEFAULT_PERSONA };
  }
}

export function saveConferencePersona(patch: Partial<ConferenceAiPersona>): ConferenceAiPersona {
  const current = loadConferencePersona();
  const next: ConferenceAiPersona = {
    ...current,
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

export function cycleConferenceAiVisibility(): ConferenceAiPersona {
  const cur = loadConferencePersona();
  const order: ConferenceAiVisibility[] = ['public', 'whisper', 'on_call'];
  const idx = order.indexOf(cur.visibility);
  const nextVis = order[(idx + 1) % order.length];
  return saveConferencePersona({ visibility: nextVis });
}

export function subscribeConferencePersona(cb: (persona: ConferenceAiPersona) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb(loadConferencePersona());
  window.addEventListener(CHANGE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function getAllConferenceRoles(persona: ConferenceAiPersona): ConferenceRolePreset[] {
  return [...BUILTIN_CONFERENCE_ROLES, ...(persona.customRoles ?? [])];
}

export function getActiveConferenceRole(persona: ConferenceAiPersona): ConferenceRolePreset {
  const all = getAllConferenceRoles(persona);
  return all.find((r) => r.id === persona.roleId) ?? BUILTIN_CONFERENCE_ROLES[0];
}

export function isExplicitCallForPersona(text: string, persona: ConferenceAiPersona): boolean {
  const clean = (text || '').trim();
  if (!clean) return false;
  if (/(?:^|\s)@(?:ki|ai|matrixel)\b/i.test(clean)) return true;
  const cs = persona.callsign.trim();
  if (cs.length >= 2) {
    const escaped = cs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|\\s)@${escaped}\\b`, 'i');
    if (re.test(clean)) return true;
  }
  return false;
}

export function hasExplicitCallForOtherTarget(text: string, persona: ConferenceAiPersona): boolean {
  const clean = (text || '').trim();
  if (!clean) return false;
  const matches = Array.from(clean.matchAll(/(?:^|\s)@([a-zA-Z0-9äöüÄÖÜß_-]{2,32})\b/g)).map((m) =>
    (m[1] || '').toLowerCase()
  );
  if (matches.length === 0) return false;
  const myCs = persona.callsign.trim().toLowerCase();
  const callsGenericAi = matches.some((m) => m === 'ki' || m === 'ai' || m === 'matrixel' || m === 'alle');
  if (callsGenericAi) return false;
  if (myCs && matches.includes(myCs)) return false;
  // Jemand hat gezielt @AndererName geschrieben -> unsere öffentliche KI drängt sich nicht dazwischen!
  return true;
}

export function resolveConferenceTurnRouting(params: {
  text: string;
  isBoundConferenceChat: boolean;
  hasConnectedPeers: boolean;
  explicitNoAiProfile: boolean;
  roomAiMode: 'host_only' | 'everyone' | 'paused';
  isRoomHost?: boolean;
  localAiMutedByHost?: boolean;
}): {
  isWhisperTurn: boolean;
  suppressLocalAi: boolean;
  persona: ConferenceAiPersona;
} {
  const persona = loadConferencePersona();
  if (!params.isBoundConferenceChat || !params.hasConnectedPeers) {
    return { isWhisperTurn: false, suppressLocalAi: false, persona };
  }
  if (params.explicitNoAiProfile) {
    return { isWhisperTurn: false, suppressLocalAi: true, persona };
  }
  if (persona.visibility === 'whisper') {
    return { isWhisperTurn: true, suppressLocalAi: false, persona };
  }
  // Vom Gastgeber per Kontextmenü stillgestellt -> öffentliche KI bleibt stumm
  if (params.localAiMutedByHost && !params.isRoomHost) {
    return { isWhisperTurn: false, suppressLocalAi: true, persona };
  }
  // '👑 KI: Nur Gastgeber' -> Gäste-KIs bleiben im öffentlichen Raum stumm!
  if (params.roomAiMode === 'host_only' && params.isRoomHost === false) {
    return { isWhisperTurn: false, suppressLocalAi: true, persona };
  }
  const calledExplicitly = isExplicitCallForPersona(params.text, persona);
  const calledSomeoneElse = hasExplicitCallForOtherTarget(params.text, persona);
  if (calledSomeoneElse && !calledExplicitly) {
    return { isWhisperTurn: false, suppressLocalAi: true, persona };
  }
  if (persona.visibility === 'on_call') {
    return { isWhisperTurn: false, suppressLocalAi: !calledExplicitly, persona };
  }
  // visibility === 'public'
  if (params.roomAiMode === 'paused' && !calledExplicitly) {
    return { isWhisperTurn: false, suppressLocalAi: true, persona };
  }
  return { isWhisperTurn: false, suppressLocalAi: false, persona };
}

export function getConferencePersonaDisplayMeta(
  defaultSenderLabel: string,
  personaOverride?: ConferenceAiPersona
): { senderName: string; roleBadge: string } {
  const persona = personaOverride ?? loadConferencePersona();
  const role = getActiveConferenceRole(persona);
  const cs = persona.callsign.trim();
  const senderName = cs ? `${cs} • ${defaultSenderLabel}` : defaultSenderLabel;
  const focusSuffix =
    persona.focusPerson && persona.focusPerson !== 'all' ? ` · 🎯 ${persona.focusPerson}` : '';
  const roleBadge = `${role.icon} ${role.label}${focusSuffix}`;
  return { senderName, roleBadge };
}

export function buildConferenceDirectorBriefing(params: {
  isWhisper: boolean;
  localUserName: string;
  peerNames: string[];
  defaultModelLabel: string;
}): string {
  const persona = loadConferencePersona();
  const role = getActiveConferenceRole(persona);
  const myName = persona.callsign.trim() || params.defaultModelLabel || 'KI-Assistent';
  const humans = [params.localUserName, ...params.peerNames].filter(Boolean).join(', ');
  const focusLine =
    persona.focusPerson && persona.focusPerson !== 'all'
      ? `Deine besondere Bezugsperson ist ${persona.focusPerson}.`
      : 'Du bist für alle Teilnehmer im Raum gleichermaßen ansprechbar.';
  const visibilityLine = params.isWhisper
    ? `MODUS: PRIVATER FLÜSTER-ASSISTENT (🔒 NUR FÜR ${params.localUserName.toUpperCase()} SICHTBAR!). Deine Antwort sieht ausschließlich ${params.localUserName} auf seinem/ihrem Gerät – die anderen Personen im Raum sehen diese Antwort NICHT. Berate ${params.localUserName} direkt, ehrlich und hilfreich zum laufenden Raum-Gespräch.`
    : `MODUS: ÖFFENTLICH AM KONFERENZTISCH (🌍 FÜR ALLE IM RAUM SICHTBAR: ${humans}). Sprich offen und natürlich in die Runde.`;

  return [
    '=== 🎭 KONFERENZ-REGIE & EIGENE IDENTITÄT ===',
    `Dein eigener Rufname in diesem Raum: "${myName}".`,
    `Deine zugewiesene Rolle: ${role.icon} ${role.label} — ${role.instruction}`,
    focusLine,
    visibilityLine,
    'WICHTIGE TISCH-REGEL: Im Verlauf können auch Antworten anderer Teilnehmer-KIs stehen (markiert als "[Teilnehmer-KI ...]:"). Halte deren Aussagen NIEMALS für deine eigenen! Antworte ausschließlich als du selbst ohne vorangestelltes Namens-Präfix.',
    '==============================================',
  ].join('\n');
}

export function applyConferencePerspectiveMirroring<
  T extends { role: 'user' | 'assistant'; content: string }
>(
  apiMessages: T[],
  historyMessages: ChatMessage[],
  ownDeviceId: string
): T[] {
  if (!ownDeviceId || apiMessages.length === 0) return apiMessages;
  // Build a fast lookup of foreign assistant contents
  const foreignAssistantByContent = new Map<string, string>();
  for (const m of historyMessages) {
    if (m.role === 'assistant' && m.type !== 'system_notice' && m.content) {
      if (m.senderDeviceId && m.senderDeviceId !== ownDeviceId) {
        foreignAssistantByContent.set(m.content.trim(), m.senderName || 'Andere Raum-KI');
      }
    }
  }
  if (foreignAssistantByContent.size === 0) return apiMessages;

  const remapped: T[] = [];
  for (const msg of apiMessages) {
    if (msg.role === 'assistant') {
      const foreignName = foreignAssistantByContent.get((msg.content || '').trim());
      if (foreignName) {
        const asUserContent = `[Teilnehmer-KI ${foreignName}]: ${msg.content}`;
        const prev = remapped[remapped.length - 1];
        if (prev && prev.role === 'user') {
          remapped[remapped.length - 1] = {
            ...prev,
            content: `${prev.content}\n\n${asUserContent}`,
          };
        } else {
          remapped.push({ ...msg, role: 'user', content: asUserContent });
        }
        continue;
      }
    }
    const prev = remapped[remapped.length - 1];
    if (prev && prev.role === 'user' && msg.role === 'user') {
      remapped[remapped.length - 1] = {
        ...prev,
        content: `${prev.content}\n\n${msg.content}`,
      };
    } else {
      remapped.push(msg);
    }
  }
  return remapped;
}
