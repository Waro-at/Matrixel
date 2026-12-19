import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Download, FileCode2, HardDrive, Loader2, RefreshCw } from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import { useTranslation } from '../../i18n/LanguageContext';

interface UmzugsPaketEintrag {
  fileName: string;
  sizeMb: number;
  sha256: string;
  createdAt: number;
  version: string;
}

interface SystemSpiegelStatus {
  ok: boolean;
  version: string;
  hostname: string;
  arch: string;
  kernel: string;
  benutzerAnzahl: number;
  linuxSchichten: {
    xdgSystemPfad: string;
    xdgSystemMb: number;
    heimatBasisPfad: string;
    heimatBasisMb: number;
    systemdUnitVorhanden: boolean;
    cageKioskUnitVorhanden: boolean;
  };
  pakete: UmzugsPaketEintrag[];
}

export const OsLinuxMigrationCard: React.FC<{ cardShell: string }> = ({ cardShell }) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<SystemSpiegelStatus | null>(null);
  const [keineAdminRechte, setKeineAdminRechte] = useState(false);
  const [mitHeimat, setMitHeimat] = useState(true);
  const [schnuert, setSchnuert] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const ladeSpiegel = useCallback(async () => {
    try {
      const res = await fetch('/api/os/migration/status', {
        headers: defaultOsBenutzerDomain.gibAuthHeaders(false),
        cache: 'no-store',
      });
      if (res.status === 403) {
        setKeineAdminRechte(true);
        setStatus(null);
        return;
      }
      if (res.ok) {
        setKeineAdminRechte(false);
        setStatus((await res.json()) as SystemSpiegelStatus);
      }
    } catch {
      // Ruhiger Fallback im reinen Android-/Offline-Modus
    }
  }, []);

  useEffect(() => {
    void ladeSpiegel();
    return defaultOsBenutzerDomain.subscribe(() => void ladeSpiegel());
  }, [ladeSpiegel]);

  const baueDownloadUrl = (fileName: string): string => {
    const uid = defaultOsBenutzerDomain.gibAktivenBenutzer().id;
    const tok = defaultOsZustandsClient.gibKontext().sessionToken;
    const params = new URLSearchParams({ mxUser: uid });
    if (tok) params.set('mxSession', tok);
    return `/api/os/migration/download/${encodeURIComponent(fileName)}?${params.toString()}`;
  };

  const handlePaketSchnueren = async () => {
    setSchnuert(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/os/migration/create-bundle', {
        method: 'POST',
        headers: defaultOsBenutzerDomain.gibAuthHeaders(true),
        body: JSON.stringify({ inklusiveHeimatDateien: mitHeimat }),
      });
      const data = (await res.json()) as { ok?: boolean; nachricht?: string; fehler?: string };
      setFeedback(data.nachricht || data.fehler || t('os.mig.errCreate'));
      await ladeSpiegel();
    } catch {
      setFeedback(t('os.mig.errCreate'));
    } finally {
      setSchnuert(false);
    }
  };

  if (!status && !keineAdminRechte) return null;

  return (
    <div className={cardShell}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-base font-bold text-[#1F1F1F] dark:text-white flex items-center gap-2">
            <Archive className="w-4 h-4 text-[var(--lumina-accent)]" />
            <span>{t('os.mig.title')}</span>
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
            {t('os.mig.subtitle')}
          </p>
        </div>
        {status && (
          <button
            type="button"
            onClick={() => void ladeSpiegel()}
            className="inline-flex items-center gap-1 rounded-xl border border-black/10 dark:border-white/15 px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t('os.mig.refreshBtn')}</span>
          </button>
        )}
      </div>

      {keineAdminRechte ? (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          {t('os.mig.adminHint')}
        </div>
      ) : (
        status && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03] p-3">
                <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  {t('os.mig.layerSystem')}
                </div>
                <div className="text-xs font-bold text-[#1F1F1F] dark:text-white mt-0.5">
                  {status.linuxSchichten.xdgSystemMb} MB · v{status.version}
                </div>
                <div className="text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">
                  {status.hostname} ({status.arch})
                </div>
              </div>

              <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03] p-3">
                <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1">
                  <HardDrive className="w-3 h-3" /> {t('os.mig.layerHome')}
                </div>
                <div className="text-xs font-bold text-[#1F1F1F] dark:text-white mt-0.5">
                  {status.linuxSchichten.heimatBasisMb} MB
                </div>
                <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  {t('os.mig.usersCount', { count: status.benutzerAnzahl })}
                </div>
              </div>

              <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03] p-3">
                <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  {t('os.mig.layerServices')}
                </div>
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {status.linuxSchichten.systemdUnitVorhanden
                    ? t('os.mig.systemdActive')
                    : t('os.mig.systemdMissing')}
                </div>
                <div className="text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">
                  Kernel {status.kernel}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#1F1F1F] dark:text-[#E2E8F0] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mitHeimat}
                onChange={(e) => setMitHeimat(e.target.checked)}
                className="rounded accent-[var(--lumina-accent)]"
              />
              <span>{t('os.mig.includeHomeLabel')}</span>
            </label>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={schnuert}
                onClick={() => void handlePaketSchnueren()}
                style={{ borderRadius: "var(--mx-radius-btn, 12px)" }} className="mx-btn-primary inline-flex items-center gap-1.5 bg-[var(--lumina-accent)] text-[var(--mx-btn-primary-fg,var(--lumina-accent-fg,#ffffff))] px-4 py-2 text-xs font-bold hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {schnuert ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
                <span>{schnuert ? t('os.mig.creatingBtn') : t('os.mig.createBtn')}</span>
              </button>

              <a
                href={baueDownloadUrl('install-on-new-linux.sh')}
                download="install-on-new-linux.sh"
                style={{ borderRadius: "var(--mx-radius-btn, 12px)" }} className="inline-flex items-center gap-1.5 border border-black/12 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-[#1F1F1F] dark:text-white hover:border-[var(--lumina-accent)]"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                <span>{t('os.mig.scriptBtn')}</span>
              </a>

              {feedback && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                  {feedback}
                </span>
              )}
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8]">
                {t('os.mig.bundlesHeader')} ({status.pakete.length})
              </div>
              {status.pakete.length === 0 ? (
                <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t('os.mig.noBundles')}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {status.pakete.slice(0, 6).map((p) => (
                    <div
                      key={p.fileName}
                      className="flex items-center justify-between gap-2 rounded-xl border border-black/8 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-[#1F1F1F] dark:text-white truncate">
                          {p.fileName}
                        </div>
                        <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                          {p.sizeMb} MB · SHA-256: {p.sha256 ? `${p.sha256.slice(0, 12)}…` : '–'}
                        </div>
                      </div>
                      <a
                        href={baueDownloadUrl(p.fileName)}
                        download={p.fileName}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0"
                      >
                        <Download className="w-3 h-3" />
                        <span>{t('os.mig.downloadBtn')}</span>
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
};
