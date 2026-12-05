import React, { useState } from 'react';
import { Plus, Trash2, Upload, UserCheck } from 'lucide-react';
import type { EaselReferenceCard } from './easelTypes';

interface Props {
  cards: EaselReferenceCard[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onAddCard: (opts: { name: string; roleKind: EaselReferenceCard['roleKind']; traitsPrompt: string; file?: File | null; useCurrentCanvas?: boolean }) => Promise<void>;
  onDeleteCard: (id: string) => void;
  hasActiveImage: boolean;
}

const ROLE_LABELS: Record<EaselReferenceCard['roleKind'], string> = {
  character: '👤 Figur',
  object: '📦 Objekt',
  style: '🎨 Stil',
  structure: '📐 Skizze',
};

export function EaselReferenceDrawer({ cards, selectedIds, onToggleSelect, onAddCard, onDeleteCard, hasActiveImage }: Props) {
  const [openAdd, setOpenAdd] = useState(false);
  const [name, setName] = useState('');
  const [roleKind, setRoleKind] = useState<EaselReferenceCard['roleKind']>('character');
  const [traits, setTraits] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [useCanvas, setUseCanvas] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onAddCard({ name: name.trim(), roleKind, traitsPrompt: traits.trim(), file, useCurrentCanvas: !file && useCanvas });
      setName(''); setTraits(''); setFile(null); setOpenAdd(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/50 p-2.5 text-xs">
      <summary className="cursor-pointer font-semibold flex items-center justify-between text-gray-800 dark:text-gray-200">
        <span className="flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5 text-blue-500" /> Figuren-, Stil- & Skizzen-Tresor ({selectedIds.length}/{cards.length})
        </span>
        <span className="text-[10px] text-blue-500">Aufklappen</span>
      </summary>

      <div className="mt-2.5 space-y-2">
        {cards.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {cards.map((c) => {
              const active = selectedIds.includes(c.id);
              return (
                <div key={c.id} className={`inline-flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] transition ${
                  active ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-200 font-semibold' : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300'
                }`}>
                  <button type="button" onClick={() => onToggleSelect(c.id)} className="flex items-center gap-1.5">
                    {c.previewUrl && <img src={c.previewUrl} alt={c.name} className="w-5 h-5 rounded object-cover" />}
                    <span>{ROLE_LABELS[c.roleKind] || '👤'} {c.name}</span>
                  </button>
                  <button type="button" onClick={() => onDeleteCard(c.id)} className="text-gray-400 hover:text-rose-500 ml-0.5"><Trash2 className="w-3 h-3" /></button>
                </div>
              );
            })}
          </div>
        )}

        {!openAdd ? (
          <button type="button" onClick={() => setOpenAdd(true)}
            className="w-full py-1.5 rounded-lg border border-dashed border-blue-400/60 text-blue-600 dark:text-blue-300 text-[11px] font-semibold flex items-center justify-center gap-1">
            <Plus className="w-3.5 h-3.5" /> Neue Figur, Stil-Vorlage oder Skizze merken
          </button>
        ) : (
          <div className="rounded-xl border border-blue-500/30 bg-white dark:bg-gray-950 p-2.5 space-y-2 text-[11px]">
            <div className="grid grid-cols-2 gap-1.5">
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (z. B. Finja / Aquarell-Look)"
                className="rounded-lg bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-2 py-1" />
              <select value={roleKind} onChange={(e) => setRoleKind(e.target.value as EaselReferenceCard['roleKind'])}
                className="rounded-lg bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-2 py-1">
                <option value="character">👤 Figur / Gesicht behalten</option>
                <option value="object">📦 Objekt behalten</option>
                <option value="style">🎨 Stil & Farben übertragen</option>
                <option value="structure">📐 Aufbau / Skizze folgen</option>
              </select>
            </div>
            <input type="text" value={traits} onChange={(e) => setTraits(e.target.value)} placeholder="Merkmale (z. B. weiße Schnee-Eule mit rotem Schal)"
              className="w-full rounded-lg bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-2 py-1" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              {hasActiveImage && !file && (
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={useCanvas} onChange={(e) => setUseCanvas(e.target.checked)} />
                  <span>Aktuelles Leinwandbild nutzen</span>
                </label>
              )}
              <label className="px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 cursor-pointer flex items-center gap-1">
                <Upload className="w-3 h-3" /> {file ? file.name.slice(0, 16) : 'Eigenes Bild wählen'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              </label>
            </div>
            <div className="flex justify-end gap-1.5">
              <button type="button" onClick={() => setOpenAdd(false)} className="px-2.5 py-1 rounded bg-gray-200 dark:bg-gray-800">Abbrechen</button>
              <button type="button" disabled={busy || !name.trim()} onClick={submit} className="px-3 py-1 rounded bg-blue-600 text-white font-semibold disabled:opacity-40">Speichern</button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
