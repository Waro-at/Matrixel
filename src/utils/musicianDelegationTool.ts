import {
  defaultKiDirigentenGesetz,
  type OrchesterMusikerRolle,
} from '../core/orchester/KiDirigentenGesetzEngine';
import { getFirebaseAuthHeaders } from '../firebase';
import type { InspectorStepCallback } from './projectInspectorTool';

export const DELEGATE_MUSICIAN_TOOL_NAME = 'delegate_to_musician';

export function isMusicianDelegationToolName(name: string | undefined): boolean {
  return name === DELEGATE_MUSICIAN_TOOL_NAME;
}

const TOOL_DESC =
  'Delegiert eine klar abgegrenzte Teilaufgabe per Mini-Notenblatt (scoreSheet) an einen lokalen 0-€-Musiker im Matrixel-KI-Orchester (Ollama auf dem Heimrechner): "hausgeist" (Schnell-Helfer), "gedaechtnis" (Verdichten/Fakten), "baumeister" (Code/Technik), "zoellner" (Datenschutz/Anonymisierung) oder "bibliothekar" (Strukturierung).';

export const DELEGATE_MUSICIAN_OPENAI_TOOL: Record<string, unknown> = {
  type: 'function',
  function: {
    name: DELEGATE_MUSICIAN_TOOL_NAME,
    description: TOOL_DESC,
    parameters: {
      type: 'object',
      properties: {
        role: {
          type: 'string',
          enum: ['hausgeist', 'gedaechtnis', 'baumeister', 'zoellner', 'bibliothekar'],
          description: 'Ziel-Musiker im lokalen KI-Orchester.',
        },
        scoreSheet: {
          type: 'string',
          description: 'Kurzes, präzises Mini-Notenblatt (Anweisung an den lokalen Musiker).',
        },
        inputText: {
          type: 'string',
          description: 'Optionaler Rohtext / Code / Datenblock zur lokalen Verarbeitung.',
        },
      },
      required: ['role', 'scoreSheet'],
    },
  },
};

export const DELEGATE_MUSICIAN_GEMINI_DECLARATION: Record<string, unknown> = {
  name: DELEGATE_MUSICIAN_TOOL_NAME,
  description: TOOL_DESC,
  parameters: {
    type: 'OBJECT',
    properties: {
      role: {
        type: 'STRING',
        description:
          'Ziel-Musiker: "hausgeist", "gedaechtnis", "baumeister", "zoellner" oder "bibliothekar".',
      },
      scoreSheet: {
        type: 'STRING',
        description: 'Kurzes, präzises Mini-Notenblatt (Anweisung an den lokalen Musiker).',
      },
      inputText: {
        type: 'STRING',
        description: 'Optionaler Rohtext / Code / Datenblock zur lokalen Verarbeitung.',
      },
    },
    required: ['role', 'scoreSheet'],
  },
};

const ROLLEN_ICONS: Record<string, string> = {
  hausgeist: '⚡ Hausgeist',
  gedaechtnis: '🧠 Gedächtnis-Pfleger',
  baumeister: '🛠️ Baumeister',
  zoellner: '🛡️ Datenschutz-Zöllner',
  bibliothekar: '📚 Bibliothekar-Musiker',
};

export async function executeMusicianDelegationTool(
  args: Record<string, unknown>,
  callbacks?: InspectorStepCallback
): Promise<string> {
  const rawRole = String(args.role || 'hausgeist').toLowerCase();
  const role: OrchesterMusikerRolle = (
    ['hausgeist', 'gedaechtnis', 'baumeister', 'zoellner', 'bibliothekar'].includes(rawRole)
      ? rawRole
      : 'hausgeist'
  ) as OrchesterMusikerRolle;
  const scoreSheet = String(args.scoreSheet || '').trim();
  const inputText = typeof args.inputText === 'string' ? args.inputText : '';
  const preferredModel = defaultKiDirigentenGesetz.ermittleLokalesModellFuerRolle(role);
  const label = ROLLEN_ICONS[role] || '🎻 Musiker';
  const stepId = 'orchester-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);

  callbacks?.onStatus?.('🎻 Dirigent übergibt Notenblatt an ' + label + '…');
  callbacks?.onStep?.({
    id: stepId,
    label: '🎻 Orchester · ' + label + ' spielt Mini-Notenblatt',
    detail: preferredModel || 'Ollama lokal',
    status: 'active',
  });

  try {
    const authHeaders = await getFirebaseAuthHeaders().catch(() => ({}));
    const res = await fetch('/api/os/orchester/delegate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Matrixel',
        ...authHeaders,
      },
      body: JSON.stringify({
        role,
        model: preferredModel || undefined,
        scoreSheet,
        inputText,
      }),
    });
    const j = (await res.json().catch(() => null)) as {
      ok?: boolean;
      modelUsed?: string;
      antwort?: string;
      dauerMs?: number;
      fehler?: string;
    } | null;

    if (res.ok && j?.ok && typeof j.antwort === 'string') {
      const dauerSek = ((j.dauerMs || 0) / 1000).toFixed(1) + 's';
      callbacks?.onStep?.({
        id: stepId,
        label: '🎻 Orchester · ' + label + ' fertig',
        detail: (j.modelUsed || preferredModel || 'lokal') + ' · ' + dauerSek,
        status: 'done',
      });
      return (
        '[' + label + ' · Lokales Modell: ' + (j.modelUsed || 'Ollama') + ']\n' + j.antwort
      );
    }

    const errMsg = j?.fehler || 'Kein lokaler Ollama-Musiker aktiv.';
    callbacks?.onStep?.({
      id: stepId,
      label: '🎻 Orchester · ' + label + ' nicht verfügbar (' + errMsg + ')',
      status: 'error',
    });
    return 'Lokaler Musiker nicht erreichbar (' + errMsg + '). Bitte erledige die Teilaufgabe direkt selbst als Dirigent.';
  } catch {
    callbacks?.onStep?.({
      id: stepId,
      label: '🎻 Orchester · ' + label + ' offline',
      status: 'error',
    });
    return 'Lokaler Musiker offline. Bitte erledige die Teilaufgabe direkt selbst als Dirigent.';
  }
}
