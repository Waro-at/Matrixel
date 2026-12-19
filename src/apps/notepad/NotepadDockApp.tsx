import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Columns2, Eye, FileEdit, FolderPlus, Lock, Paperclip, Search, Trash2, WrapText } from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultFileManagerClient } from '../../modules/fileManager/fileManagerClient';
import { MatrixelDockApp, defaultOsDockAppRegistry } from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';
import { MATRIXEL_FILE_DND_MIME } from '../universalVorschau/UniversalVorschauDockApp';

export interface NotepadDateiAnfrage {
  relPath: string;
  name?: string;
}

const TEXT_ENDUNGEN = new Set([
  '.md', '.markdown', '.txt', '.json', '.csv', '.tsv', '.yml', '.yaml', '.toml', '.ini', '.conf',
  '.cfg', '.log', '.sh', '.bash', '.py', '.ts', '.tsx', '.js', '.jsx', '.css', '.html', '.xml', '.sql', '.env',
]);

export function istNotepadTextDatei(dateiName: string): boolean {
  const lower = (dateiName || '').toLowerCase();
  const punkt = lower.lastIndexOf('.');
  if (punkt < 0) return false;
  return TEXT_ENDUNGEN.has(lower.slice(punkt));
}

export function oeffneDateiImNotepadDock(req: NotepadDateiAnfrage): void {
  const instanceId = `notepad::${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  defaultOsDockAppRegistry.register(new NotepadDockApp(instanceId, req));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop' } }));
  }
  defaultOsDockAppRegistry.openApp(instanceId);
}

const NotepadInhalt: React.FC<{
  dockProps: OsDockPanelRenderProps;
  initialRequest: NotepadDateiAnfrage | null;
}> = ({ dockProps, initialRequest }) => {
  const { language } = useTranslation();
  const en = (language || 'de').toLowerCase().startsWith('en');

  const [relPath, setRelPath] = useState(initialRequest?.relPath || '');
  const [dateiName, setDateiName] = useState(initialRequest?.name || initialRequest?.relPath.split('/').pop() || 'notiz-1.md');
  const [inhalt, setInhalt] = useState('');
  const [gespeichertInhalt, setGespeichertInhalt] = useState('');
  const [kiGesperrt, setKiGesperrt] = useState(false);
  const [modus, setModus] = useState<'edit' | 'split' | 'preview'>('edit');
  const [umbruch, setUmbruch] = useState(true);
  const [schriftPx, setSchriftPx] = useState(13);
  const [sucheOffen, setSucheOffen] = useState(false);
  const [suchText, setSuchText] = useState('');
  const [ersetzText, setErsetzText] = useState('');
  const [status, setStatus] = useState('');

  const ungespeichert = inhalt !== gespeichertInhalt;

  useEffect(() => {
    dockProps.onUpdateMeta({
      title: dateiName || 'Notepad',
      badge: ungespeichert ? '●' : undefined,
    });
  }, [dateiName, ungespeichert, dockProps]);

  const ladeDatei = useCallback(async (zielPfad: string, zielName?: string) => {
    if (!zielPfad) return;
    const prev = await defaultFileManagerClient.fetchHumanPreview(zielPfad);
    setRelPath(zielPfad);
    setDateiName(zielName || zielPfad.split('/').pop() || zielPfad);
    const txt = prev.ok && typeof prev.textContent === 'string' ? prev.textContent : '';
    setInhalt(txt);
    setGespeichertInhalt(txt);
    setKiGesperrt(prev.aiAccess === 'locked');
  }, []);

  useEffect(() => {
    if (initialRequest?.relPath) void ladeDatei(initialRequest.relPath, initialRequest.name);
  }, [initialRequest, ladeDatei]);

  const speichereDatei = useCallback(async () => {
    const sauberName = dateiName.trim() || 'notiz.md';
    const ordner = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '';
    const altName = relPath ? relPath.split('/').pop() || '' : '';
    let zielRel = relPath || sauberName;

    if (relPath && sauberName !== altName) {
      await defaultFileManagerClient.renameItem(relPath, sauberName, ordner);
      zielRel = ordner ? `${ordner}/${sauberName}` : sauberName;
    }
    const res = await defaultFileManagerClient.writeTextFile(zielRel, inhalt);
    if (res.ok !== false) {
      setRelPath(zielRel);
      setGespeichertInhalt(inhalt);
      setStatus(en ? '✓ Saved' : '✓ Gespeichert');
      window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
    } else {
      setStatus(en ? 'Save failed' : 'Fehler beim Speichern');
    }
    window.setTimeout(() => setStatus(''), 2200);
  }, [dateiName, relPath, inhalt, en]);

  const neueLeereDatei = async () => {
    const neu = `notiz-${new Date().toISOString().slice(11, 16).replace(':', '')}.md`;
    await defaultFileManagerClient.writeTextFile(neu, '');
    setRelPath(neu);
    setDateiName(neu);
    setInhalt('');
    setGespeichertInhalt('');
    window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
  };

  const inPapierkorb = async () => {
    if (!relPath) { dockProps.onCloseCompletely(); return; }
    await fetch('/api/files/delete', {
      method: 'POST',
      headers: { ...defaultOsBenutzerDomain.gibAuthHeaders(true), 'X-Requested-With': 'Matrixel' },
      body: JSON.stringify({ relPath }),
    });
    window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
    dockProps.onCloseCompletely();
  };

  const ersetzeAlle = () => {
    if (!suchText) return;
    setInhalt((alt) => alt.split(suchText).join(ersetzText));
  };

  const statistik = useMemo(() => {
    const zeilen = inhalt ? inhalt.split('\n').length : 1;
    const woerter = inhalt.trim() ? inhalt.trim().split(/\s+/).length : 0;
    return { zeilen, woerter, zeichen: inhalt.length };
  }, [inhalt]);

  return (
    <div
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void speichereDatei(); }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); setSucheOffen((v) => !v); }
      }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(MATRIXEL_FILE_DND_MIME)) e.preventDefault(); }}
      onDrop={(e) => {
        e.preventDefault();
        try {
          const p = JSON.parse(e.dataTransfer.getData(MATRIXEL_FILE_DND_MIME));
          if (p?.relPath) void ladeDatei(p.relPath, p.name);
        } catch {}
      }}
      className="mx-ui-shell h-full w-full flex flex-col overflow-hidden text-xs"
    >
      {/* Werkzeugleiste */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-[var(--mx-divider-color)] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button type="button" onClick={() => void neueLeereDatei()} title={en ? 'New file' : 'Neue Datei'} className="mx-ui-btn p-1.5 cursor-pointer">
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <input
            type="text"
            value={dateiName}
            onChange={(e) => setDateiName(e.target.value)}
            className="mx-ui-input px-2 py-1 text-xs font-bold min-w-[120px] max-w-[220px]"
          />
          {kiGesperrt && (
            <span className="mx-ui-chip inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold">
              <Lock className="w-3 h-3" /> 🔒
            </span>
          )}
          {ungespeichert && <span className="text-[10px] font-extrabold text-[var(--lumina-accent)]">●</span>}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {[
            { id: 'edit' as const, icon: FileEdit, t: 'Editor' },
            { id: 'split' as const, icon: Columns2, t: 'Split' },
            { id: 'preview' as const, icon: Eye, t: en ? 'Preview' : 'Vorschau' },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <button key={m.id} type="button" onClick={() => setModus(m.id)} title={m.t} className={`${modus === m.id ? 'mx-ui-btn-primary' : 'mx-ui-btn'} p-1.5 cursor-pointer`}>
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}

          <button type="button" onClick={() => setSucheOffen((v) => !v)} title="Strg+F" className={`${sucheOffen ? 'mx-ui-btn-primary' : 'mx-ui-btn'} p-1.5 cursor-pointer`}>
            <Search className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setUmbruch((u) => !u)} title={en ? 'Word wrap' : 'Zeilenumbruch'} className={`${umbruch ? 'mx-ui-btn-primary' : 'mx-ui-btn'} p-1.5 cursor-pointer`}>
            <WrapText className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setSchriftPx((s) => (s >= 18 ? 12 : s + 2))} className="mx-ui-btn px-2 py-1 font-mono font-bold cursor-pointer">
            {schriftPx}px
          </button>

          {relPath && !kiGesperrt && (
            <button type="button" onClick={async () => { const r = await defaultFileManagerClient.sendFileToChat(relPath); setStatus(r.ok ? '✓ Chat' : (r.error || '🔒')); }} title="In Chat" className="mx-ui-btn p-1.5 cursor-pointer">
              <Paperclip className="w-3.5 h-3.5" />
            </button>
          )}
          <button type="button" onClick={() => void inPapierkorb()} title={en ? 'Move to Trash' : 'In den Papierkorb'} className="mx-ui-btn p-1.5 cursor-pointer">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => void speichereDatei()} className="mx-ui-btn-primary inline-flex items-center gap-1 px-2.5 py-1 font-extrabold cursor-pointer">
            <Check className="w-3.5 h-3.5" />
            <span>{status || (en ? 'Save' : 'Speichern')}</span>
          </button>
        </div>
      </div>

      {/* Suchen & Ersetzen */}
      {sucheOffen && (
        <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 border-b border-[var(--mx-divider-color)] mx-ui-subcard rounded-none shrink-0">
          <input type="text" value={suchText} onChange={(e) => setSuchText(e.target.value)} placeholder={en ? 'Find…' : 'Suchen…'} className="mx-ui-input px-2 py-1 text-xs flex-1 min-w-[100px]" />
          <input type="text" value={ersetzText} onChange={(e) => setErsetzText(e.target.value)} placeholder={en ? 'Replace with…' : 'Ersetzen durch…'} className="mx-ui-input px-2 py-1 text-xs flex-1 min-w-[100px]" />
          <button type="button" onClick={ersetzeAlle} className="mx-ui-btn-primary px-2.5 py-1 font-bold cursor-pointer">
            {en ? 'Replace All' : 'Alle ersetzen'}
          </button>
        </div>
      )}

      {/* Hauptbühne: Editor / Split / Vorschau */}
      <div data-mx-ki-locked={kiGesperrt ? 'true' : undefined} className={`flex-1 min-h-0 grid ${modus === 'split' ? 'grid-cols-2 divide-x divide-[var(--mx-divider-color)]' : 'grid-cols-1'}`}>
        {modus !== 'preview' && (
          <textarea
            value={inhalt}
            onChange={(e) => setInhalt(e.target.value)}
            spellCheck={false}
            style={{ fontSize: `${schriftPx}px`, whiteSpace: umbruch ? 'pre-wrap' : 'pre' }}
            placeholder={en ? 'Write text, notes or code… (Ctrl+S to save)' : 'Text, Markdown oder Code schreiben… (Strg+S speichert direkt im Heimat-Ordner)'}
            className="w-full h-full resize-none bg-[var(--mx-code-bg,transparent)] text-[var(--mx-code-fg,inherit)] p-3 font-mono leading-relaxed outline-none overflow-auto"
          />
        )}
        {modus !== 'edit' && (
          <div style={{ fontSize: `${schriftPx}px` }} className="w-full h-full overflow-auto p-3.5 space-y-2 leading-relaxed select-text">
            {inhalt.split('\n').map((z, i) => {
              if (z.startsWith('### ')) return <h3 key={i} className="font-extrabold text-sm pt-1">{z.slice(4)}</h3>;
              if (z.startsWith('## ')) return <h2 key={i} className="font-extrabold text-base pt-1.5 border-b border-[var(--mx-divider-color)] pb-0.5">{z.slice(3)}</h2>;
              if (z.startsWith('# ')) return <h1 key={i} className="font-extrabold text-lg pt-1.5">{z.slice(2)}</h1>;
              if (z.startsWith('- ') || z.startsWith('* ')) return <div key={i} className="pl-3">• {z.slice(2)}</div>;
              return <p key={i} className="min-h-[1em] whitespace-pre-wrap">{z}</p>;
            })}
          </div>
        )}
      </div>

      {/* Fußzeile */}
      <div className="flex items-center justify-between px-3 py-1 border-t border-[var(--mx-divider-color)] text-[10px] mx-ui-muted shrink-0 font-mono">
        <span className="truncate">{relPath || (en ? 'Unsaved draft' : 'Neue Datei')}</span>
        <span>{statistik.zeilen} Z · {statistik.woerter} W · {statistik.zeichen} Ch</span>
      </div>
    </div>
  );
};

export class NotepadDockApp extends MatrixelDockApp {
  public override erzeugeNeueInstanz(neueId: string): MatrixelDockApp {
    return new NotepadDockApp(neueId, null);
  }
  private readonly initialRequest: NotepadDateiAnfrage | null;
  private readonly istInstanz: boolean;

  public constructor(instanceId = 'notepad', initialRequest: NotepadDateiAnfrage | null = null) {
    super({
      id: instanceId,
      title: initialRequest?.name || 'Notepad',
      icon: '📝',
      defaultZone: 'center-right',
      minWidthPx: 400,
      minHeightPx: 280,
    });
    this.initialRequest = initialRequest;
    this.istInstanz = instanceId !== 'notepad';
  }

  public override renderContent(props: OsDockPanelRenderProps): React.ReactNode {
    const wrapped: OsDockPanelRenderProps = this.istInstanz
      ? {
          ...props,
          onCloseCompletely: () => {
            props.onCloseCompletely();
            defaultOsDockAppRegistry.unregister(this.id);
          },
        }
      : props;
    return <NotepadInhalt dockProps={wrapped} initialRequest={this.initialRequest} />;
  }
}
