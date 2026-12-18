import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { erstelleMatrixelMiniSdk } from './MatrixelMiniSdk';
import {
  ladeLaufzeitAppKomponente,
  type ServerLaufzeitAppInfo,
} from './LaufzeitAppLoader';
import type { MatrixelAppKomponentenProps } from './AppRegistry';

export interface LaufzeitDockAppInhaltProps {
  app: ServerLaufzeitAppInfo;
  onClose: () => void;
}

/**
 * Rahmenloser Kapsel-Inhalt für jede User-Space-Laufzeit-App im Magnet-Dock.
 * Läuft direkt in MatrixelDockApp (<OsDockSnapFrame> + <AppFrame>) ohne Windows-Titelbalken.
 */
export const LaufzeitDockAppInhalt: React.FC<LaufzeitDockAppInhaltProps> = ({ app, onClose }) => {
  const [Komponente, setKomponente] =
    useState<React.ComponentType<MatrixelAppKomponentenProps> | null>(null);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  const [snapshotAnzahl, setSnapshotAnzahl] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  const ladeApp = useCallback(async () => {
    setLaedt(true);
    setFehler(null);
    const res = await ladeLaufzeitAppKomponente(app.id);
    if (!res.ok) {
      setFehler(res.error);
      setKomponente(null);
    } else {
      setKomponente(() => res.Komponente);
    }
    try {
      const snapRes = await fetch(`/api/apps/${encodeURIComponent(app.id)}/snapshots`, {
        cache: 'no-store',
      });
      const snapData = await snapRes.json();
      setSnapshotAnzahl(Array.isArray(snapData?.snapshots) ? snapData.snapshots.length : 0);
    } catch {
      setSnapshotAnzahl(0);
    }
    setLaedt(false);
  }, [app.id]);

  useEffect(() => {
    void ladeApp();
  }, [ladeApp]);

  const sdk = useMemo(
    () =>
      erstelleMatrixelMiniSdk({
        appId: app.id,
        onClose,
      }),
    [app.id, onClose]
  );

  const erstelleSnapshot = async () => {
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(app.id)}/snapshot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setStatus(data?.error || 'Snapshot fehlgeschlagen.');
        return;
      }
      setSnapshotAnzahl((n) => n + 1);
      setStatus('📸 Snapshot gesichert!');
      window.setTimeout(() => setStatus(null), 2400);
    } catch {
      setStatus('Server für Snapshot nicht erreichbar.');
    }
  };

  const fuehreZeitreiseAus = async () => {
    setStatus('Stelle vorherigen Stand wieder her…');
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(app.id)}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setStatus(data?.error || 'Zeitreise fehlgeschlagen.');
        return;
      }
      setStatus('⏪ Vorheriger Stand wiederhergestellt!');
      await ladeApp();
      window.setTimeout(() => setStatus(null), 2400);
    } catch {
      setStatus('Server für Zeitreise nicht erreichbar.');
    }
  };

  const starteUmbau = () => {
    const prompt = [
      '🏗️ LAIEN-BAUMEISTER-MODUS (Matrixel Steckdosen-App):',
      `Bitte ändere die bestehende App "${app.titel}" (ID: ${app.id}) im Ordner ~/Matrixel/apps/${app.id}/.`,
      'WICHTIG: Rufe vor dem Überschreiben zuerst POST /api/apps/' + app.id + '/snapshot auf!',
      'Nutze ausschließlich das Matrixel Mini-SDK (sdk.ui, sdk.data, sdk.ai, sdk.files, sdk.dock).',
      '',
      'Mein Änderungswunsch:',
    ].join('\n');
    window.dispatchEvent(new CustomEvent('matrixel:composer-insert-text', { detail: { text: prompt } }));
  };

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden">
      {/* Kompakte Kapsel-Werkzeugzeile ohne Windows-Titelbalken */}
      <div className="flex items-center justify-end gap-1 px-2 py-1 shrink-0 opacity-80 hover:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={() => void erstelleSnapshot()}
          title="Aktuellen Stand dieser App als Snapshot sichern"
          className="mx-btn px-2 py-0.5 text-[11px] cursor-pointer"
        >
          📸
        </button>
        <button
          type="button"
          onClick={() => void fuehreZeitreiseAus()}
          disabled={snapshotAnzahl === 0}
          title="Letzten Snapshot dieser App wiederherstellen"
          className="mx-btn px-2 py-0.5 text-[11px] cursor-pointer disabled:opacity-40"
        >
          ⏪ {snapshotAnzahl}
        </button>
        <button
          type="button"
          onClick={starteUmbau}
          title="Diese App mit KI umbauen"
          className="mx-btn px-2 py-0.5 text-[11px] cursor-pointer"
        >
          ✨
        </button>
      </div>

      {status && (
        <div className="mx-2 mb-1.5 mx-card px-2.5 py-1 text-[11px] shrink-0">{status}</div>
      )}

      <div className="flex-1 min-h-0 overflow-auto px-2 pb-2">
        {laedt && (
          <div className="h-full flex items-center justify-center text-xs opacity-75">
            Starte {app.titel}…
          </div>
        )}
        {!laedt && fehler && (
          <div className="mx-card p-3 text-xs text-rose-500 whitespace-pre-wrap">{fehler}</div>
        )}
        {!laedt && !fehler && Komponente && <Komponente sdk={sdk} />}
      </div>
    </div>
  );
};
