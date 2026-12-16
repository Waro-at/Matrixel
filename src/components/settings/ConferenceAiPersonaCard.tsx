import React, { useEffect, useState } from 'react';
import { Lock, Globe, Hand, Plus, Trash2 } from 'lucide-react';
import type { P2PStatusSnapshot } from '../../services/p2pSync';
import {
  getAllConferenceRoles,
  loadConferencePersona,
  saveConferencePersona,
  subscribeConferencePersona,
  type ConferenceAiPersona,
  type ConferenceAiVisibility,
} from '../../modules/conference/conferenceDirector';

export interface ConferenceAiPersonaCardProps {
  p2pStatus: P2PStatusSnapshot;
  localUserName?: string;
}

export const ConferenceAiPersonaCard: React.FC<ConferenceAiPersonaCardProps> = ({
  p2pStatus,
  localUserName,
}) => {
  const [persona, setPersona] = useState<ConferenceAiPersona>(() => loadConferencePersona());
  const [addingCustom, setAddingCustom] = useState(false);
  const [customIcon, setCustomIcon] = useState('🦉');
  const [customLabel, setCustomLabel] = useState('');
  const [customInstr, setCustomInstr] = useState('');

  useEffect(() => subscribeConferencePersona(setPersona), []);

  const allRoles = getAllConferenceRoles(persona);
  const peerNames = Array.from(
    new Set(
      [
        localUserName?.trim(),
        ...(p2pStatus.connectedPeers ?? []).map((p) => (p.senderName || p.displayName || '').trim()),
      ].filter((n): n is string => Boolean(n && n.length > 0))
    )
  );

  const setVis = (visibility: ConferenceAiVisibility) => {
    setPersona(saveConferencePersona({ visibility }));
  };

  const handleSaveCustomRole = () => {
    const cleanLabel = customLabel.trim();
    const cleanInstr = customInstr.trim();
    if (!cleanLabel || !cleanInstr) return;
    const newId = `custom-${Date.now().toString(36)}`;
    const nextCustom = [
      ...(persona.customRoles ?? []),
      {
        id: newId,
        icon: customIcon.trim() || '✨',
        label: cleanLabel,
        instruction: cleanInstr,
        isCustom: true,
      },
    ];
    setPersona(saveConferencePersona({ customRoles: nextCustom, roleId: newId }));
    setCustomLabel('');
    setCustomInstr('');
    setAddingCustom(false);
  };

  const handleDeleteCustomRole = (id: string) => {
    const nextCustom = (persona.customRoles ?? []).filter((r) => r.id !== id);
    const nextRoleId = persona.roleId === id ? 'supporter' : persona.roleId;
    setPersona(saveConferencePersona({ customRoles: nextCustom, roleId: nextRoleId }));
  };

  return (
    <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/28 p-4 space-y-4">
      <div className="space-y-1">
        <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
          🎭 Meine eigene KI im Konferenzraum (Rolle & Sichtbarkeit)
        </div>
        <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
          Bestimme für dieses Gerät, ob deine KI offen für alle am Konferenztisch mitredet oder nur für dich allein als privater Assistent sichtbar ist.
        </p>
      </div>

      {/* 3 Sichtbarkeits-Karten */}
      <div data-hebamme-spot="set-conf-persona-vis" className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl p-1 -mx-1">
        <button
          type="button"
          onClick={() => setVis('public')}
          className={`rounded-xl border p-2.5 text-left transition-all ${
            persona.visibility === 'public'
              ? 'border-emerald-500 bg-emerald-500/12 text-emerald-950 dark:text-emerald-100 ring-1 ring-emerald-500/40'
              : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/6 text-[#1F1F1F] dark:text-[#E3E3E3]'
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>🌍 Im Raum sichtbar</span>
          </div>
          <div className="mt-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
            Alle im Raum sehen meine KI mit Rufname & Rolle.
          </div>
        </button>

        <button
          type="button"
          onClick={() => setVis('whisper')}
          className={`rounded-xl border p-2.5 text-left transition-all ${
            persona.visibility === 'whisper'
              ? 'border-purple-500 bg-purple-500/12 text-purple-950 dark:text-purple-100 ring-1 ring-purple-500/40'
              : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/6 text-[#1F1F1F] dark:text-[#E3E3E3]'
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Lock className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
            <span>🔒 Privat-Assistent</span>
          </div>
          <div className="mt-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
            Nur ich sehe Frage & Antwort auf diesem Gerät.
          </div>
        </button>

        <button
          type="button"
          onClick={() => setVis('on_call')}
          className={`rounded-xl border p-2.5 text-left transition-all ${
            persona.visibility === 'on_call'
              ? 'border-amber-500 bg-amber-500/12 text-amber-950 dark:text-amber-100 ring-1 ring-amber-500/40'
              : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/6 text-[#1F1F1F] dark:text-[#E3E3E3]'
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Hand className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>✋ Nur auf Zuruf</span>
          </div>
          <div className="mt-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
            Antwortet erst bei @Rufname oder @ki im Text.
          </div>
        </button>
      </div>

      {/* Rufname + Bezugsperson */}
      <div data-hebamme-spot="set-conf-persona-name" className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl p-1 -mx-1">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
            Rufname meiner KI (optional)
          </label>
          <input
            type="text"
            maxLength={32}
            value={persona.callsign}
            onChange={(e) => setPersona(saveConferencePersona({ callsign: e.target.value }))}
            placeholder="z. B. Luna, Nova, Sokrates …"
            className="w-full min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-white/60 dark:bg-white/[0.04] px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
            Bezugsperson im Gespräch
          </label>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setPersona(saveConferencePersona({ focusPerson: 'all' }))}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                persona.focusPerson === 'all'
                  ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                  : 'border-black/10 dark:border-white/12 text-[#5F6368] dark:text-[#9AA0A6]'
              }`}
            >
              🌍 Für alle da
            </button>
            {peerNames.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setPersona(saveConferencePersona({ focusPerson: name }))}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  persona.focusPerson === name
                    ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                    : 'border-black/10 dark:border-white/12 text-[#5F6368] dark:text-[#9AA0A6]'
                }`}
              >
                🎯 {name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Rollen-Vorlagen + Eigene Rolle speichern */}
      <div className="space-y-2" data-hebamme-spot="set-conf-persona-role">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
            Charakter / Rolle auswählen
          </span>
          <button
            type="button"
            onClick={() => setAddingCustom((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-black/12 dark:border-white/15 px-2 py-1 text-[11px] font-medium text-[var(--lumina-accent-text)] hover:bg-black/4 dark:hover:bg-white/6"
          >
            <Plus className="w-3 h-3" />
            <span>Eigene Rolle speichern</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {allRoles.map((r) => {
            const active = persona.roleId === r.id;
            return (
              <div key={r.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setPersona(saveConferencePersona({ roleId: r.id }))}
                  title={r.instruction}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                      : 'border-black/10 dark:border-white/12 hover:bg-black/4 dark:hover:bg-white/6 text-[#1F1F1F] dark:text-[#E3E3E3]'
                  } ${r.isCustom ? 'rounded-r-none border-r-0' : ''}`}
                >
                  <span>{r.icon}</span>
                  <span>{r.label}</span>
                </button>
                {r.isCustom && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomRole(r.id)}
                    title="Rolle löschen"
                    className="rounded-r-xl border border-black/10 dark:border-white/12 px-1.5 py-1.5 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {addingCustom && (
          <div className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white/60 dark:bg-white/[0.04] p-3 space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={4}
                value={customIcon}
                onChange={(e) => setCustomIcon(e.target.value)}
                className="w-12 rounded-lg border border-black/12 dark:border-white/12 bg-white/80 dark:bg-black/28 px-2 py-1 text-center text-sm"
                placeholder="🦉"
              />
              <input
                type="text"
                maxLength={28}
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Rollen-Name (z. B. Diplomat, Coach …)"
                className="flex-1 rounded-lg border border-black/12 dark:border-white/12 bg-white/80 dark:bg-black/28 px-2.5 py-1 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
              />
            </div>
            <textarea
              rows={2}
              value={customInstr}
              onChange={(e) => setCustomInstr(e.target.value)}
              placeholder="Wie soll sich diese KI im Raum verhalten?"
              className="w-full rounded-lg border border-black/12 dark:border-white/12 bg-white/80 dark:bg-black/28 px-2.5 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingCustom(false)}
                className="rounded-lg px-2.5 py-1 text-xs text-[#5F6368] dark:text-[#9AA0A6]"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={!customLabel.trim() || !customInstr.trim()}
                onClick={handleSaveCustomRole}
                className="rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1 text-xs font-semibold disabled:opacity-50"
              >
                Rolle speichern
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
