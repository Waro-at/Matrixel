import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  Download,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation } from '../types/chat';
import { ConfirmDialog } from './ConfirmDialog';
import { useTranslation } from '../i18n/LanguageContext';
import { ResizableModalFrame } from './ui/ResizableModalFrame';

interface ArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  conversations: Conversation[];
  isCloudSynced?: boolean;
  onOpenArchivedConversation: (id: string) => void;
  onRestoreConversation: (id: string) => void;
  onExportConversation: (id: string) => void;
  onExportConversationPdf?: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onBulkArchiveOlderThan: (days: number) => void;
}

type ArchiveFilterType = 'all' | 'images' | 'documents';
type ArchiveSortOrder = 'archivedDesc' | 'updatedDesc' | 'messagesDesc';

function hasConvImages(conv: Conversation): boolean {
  if (conv.hasImages) return true;
  return conv.messages.some((m) =>
    m.attachments?.some((a) => a.mimeType.startsWith('image/'))
  );
}

function hasConvDocuments(conv: Conversation): boolean {
  if (conv.hasDocuments) return true;
  return conv.messages.some((m) =>
    m.attachments?.some((a) => !a.mimeType.startsWith('image/'))
  );
}

function getConvModelLabel(conv: Conversation, ollamaLocalLabel: string): string {
  if (conv.modelOverride) return conv.modelOverride;
  const lastAssistant = [...conv.messages]
    .reverse()
    .find((m) => m.role === 'assistant' && m.modelLabel);
  if (lastAssistant?.modelLabel) return lastAssistant.modelLabel;
  return conv.profileId === 'ollama-local'
    ? ollamaLocalLabel
    : conv.profileId === 'llamacpp-local'
    ? 'LM Studio / llama.cpp'
    : 'Gemini Cloud';
}

export const ArchiveModal: React.FC<ArchiveModalProps> = ({
  isOpen,
  onClose,
  conversations,
  isCloudSynced = false,
  onOpenArchivedConversation,
  onRestoreConversation,
  onExportConversation,
  onExportConversationPdf,
  onDeleteConversation,
  onBulkArchiveOlderThan,
}) => {
  const { t, locale } = useTranslation();
  const [queryText, setQueryText] = useState('');
  const [filterType, setFilterType] = useState<ArchiveFilterType>('all');
  const [selectedModel, setSelectedModel] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<ArchiveSortOrder>('archivedDesc');
  const [pendingDeleteConv, setPendingDeleteConv] = useState<Conversation | null>(null);

  const ollamaLocalLabel = t('common.ollamaLocal');

  const archivedConversations = useMemo(
    () => conversations.filter((c) => Boolean(c.archived)),
    [conversations]
  );

  const olderActiveCount = useMemo(() => {
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    return conversations.filter((c) => !c.archived && !c.pinned && c.updatedAt < cutoff).length;
  }, [conversations]);

  const availableModels = useMemo(() => {
    const set = new Set<string>();
    for (const c of archivedConversations) {
      set.add(getConvModelLabel(c, ollamaLocalLabel));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, locale));
  }, [archivedConversations, ollamaLocalLabel, locale]);

  const filteredItems = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const results: Array<{ conv: Conversation; snippet: string | null }> = [];

    for (const c of archivedConversations) {
      if (filterType === 'images' && !hasConvImages(c)) continue;
      if (filterType === 'documents' && !hasConvDocuments(c)) continue;

      const modelLabel = getConvModelLabel(c, ollamaLocalLabel);
      if (selectedModel !== 'all' && modelLabel !== selectedModel) continue;

      if (!q) {
        results.push({ conv: c, snippet: c.lastMessagePreview ?? null });
        continue;
      }

      const titleMatch = c.title.toLowerCase().includes(q);
      const previewMatch = Boolean(c.lastMessagePreview?.toLowerCase().includes(q));
      const modelMatch = modelLabel.toLowerCase().includes(q);
      const matchedMsg = c.messages.find(
        (m) =>
          m.content.toLowerCase().includes(q) ||
          m.attachments?.some((a) => a.name.toLowerCase().includes(q))
      );

      if (titleMatch || previewMatch || modelMatch || matchedMsg) {
        let snippet: string | null = c.lastMessagePreview ?? null;
        if (matchedMsg && matchedMsg.content) {
          const idx = matchedMsg.content.toLowerCase().indexOf(q);
          if (idx !== -1) {
            const start = Math.max(0, idx - 28);
            const end = Math.min(matchedMsg.content.length, idx + q.length + 68);
            const slice = matchedMsg.content.slice(start, end).replace(/\s+/g, ' ').trim();
            snippet = `${start > 0 ? '…' : ''}${slice}${end < matchedMsg.content.length ? '…' : ''}`;
          }
        }
        results.push({ conv: c, snippet });
      }
    }

    results.sort((a, b) => {
      if (sortOrder === 'messagesDesc') {
        const countA = a.conv.messageCount ?? a.conv.messages.length;
        const countB = b.conv.messageCount ?? b.conv.messages.length;
        return countB - countA;
      }
      if (sortOrder === 'updatedDesc') {
        return b.conv.updatedAt - a.conv.updatedAt;
      }
      return (b.conv.archivedAt ?? b.conv.updatedAt) - (a.conv.archivedAt ?? a.conv.updatedAt);
    });

    return results;
  }, [archivedConversations, filterType, selectedModel, queryText, sortOrder, ollamaLocalLabel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <ResizableModalFrame
        storageKey="archive"
        defaultWidth={768}
        minWidth={520}
        maxWidth={1180}
        ariaLabel={t('archive.title')}
        onClick={(e) => e.stopPropagation()}
        className="mx-window w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Mobile Grab Handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-black/15 dark:bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-black/8 dark:border-white/8">
          <div className="flex items-center gap-2.5 min-w-0">
            <Archive className="w-5 h-5 text-[var(--lumina-accent-text)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                {t('archive.title')}
              </h2>
              <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                {archivedConversations.length === 1
                  ? t('archive.countOne')
                  : t('archive.countMany', { count: archivedConversations.length })}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5]"
            aria-label={t('common.close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Smart Search & Filters */}
        <div className="px-5 py-3.5 border-b border-black/8 dark:border-white/8 space-y-3 bg-[var(--lumina-surface)]/55">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 absolute left-3 text-[#5F6368] dark:text-[#9AA0A6] pointer-events-none" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={t('archive.searchPlaceholder')}
              aria-label={t('archive.searchPlaceholder')}
              className="w-full min-h-[44px] rounded-xl bg-[var(--lumina-bg)] border border-black/10 dark:border-white/10 pl-9 pr-9 text-sm text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368] dark:placeholder:text-[#9AA0A6] focus:outline-none focus:border-[var(--lumina-accent)] [&::-webkit-search-cancel-button]:hidden"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                className="absolute right-1 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/8 dark:hover:bg-white/10"
                aria-label={t('sidebar.clearSearch')}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Interactive Filter Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--lumina-bg)]/80 border border-black/8 dark:border-white/8">
              {(
                [
                  { id: 'all', label: t('arch.filterAll'), icon: null },
                  { id: 'images', label: t('arch.filterImages'), icon: <ImageIcon className="w-3.5 h-3.5" /> },
                  { id: 'documents', label: t('arch.filterDocs'), icon: <FileText className="w-3.5 h-3.5" /> },
                ] as Array<{ id: ArchiveFilterType; label: string; icon: React.ReactNode }>
              ).map((tab) => {
                const active = filterType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterType(tab.id)}
                    className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                        : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {availableModels.length > 1 && (
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  aria-label={t('arch.allModels')}
                  className="min-h-[38px] rounded-xl bg-[var(--lumina-bg)] border border-black/10 dark:border-white/10 px-2.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                >
                  <option value="all">{t('arch.allModels')}</option>
                  {availableModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}

              <div className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-bg)] border border-black/10 dark:border-white/10 px-2.5 min-h-[38px]">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#5F6368] dark:text-[#9AA0A6] shrink-0" />
                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as ArchiveSortOrder)}
                  aria-label={t('arch.sortArchived')}
                  className="bg-transparent text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none py-1"
                >
                  <option value="archivedDesc">{t('arch.sortArchived')}</option>
                  <option value="updatedDesc">{t('arch.sortUpdated')}</option>
                  <option value="messagesDesc">{t('arch.sortMessages')}</option>
                </select>
              </div>
            </div>
          </div>

          {olderActiveCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/8 dark:border-white/8 bg-[var(--lumina-bg)]/70 px-3 py-2">
              <span className="text-xs text-[#444746] dark:text-[#C4C7C5]">
                {olderActiveCount === 1
                  ? t('arch.olderCountOne')
                  : t('arch.olderCountMany', { count: olderActiveCount })}
              </span>
              <button
                type="button"
                onClick={() => onBulkArchiveOlderThan(14)}
                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--lumina-accent-soft)] hover:bg-[var(--lumina-accent-soft-hover)] text-[var(--lumina-accent-soft-fg)] px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('arch.cleanupBtn')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Archive List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 pb-safe">
          {archivedConversations.length === 0 ? (
            <div className="py-12 text-center space-y-2 max-w-md mx-auto">
              <Archive className="w-8 h-8 mx-auto text-[#5F6368] dark:text-[#9AA0A6] opacity-70" />
              <div className="text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                {t('archive.emptyTitle')}
              </div>
              <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                {t('archive.emptyDesc')}
              </p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                {t('archive.noMatches')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQueryText('');
                  setFilterType('all');
                  setSelectedModel('all');
                }}
                className="text-xs font-medium text-[var(--lumina-accent-text)] hover:underline"
              >
                {t('arch.resetFilter')}
              </button>
            </div>
          ) : (
            filteredItems.map(({ conv, snippet }) => {
              const msgCount = conv.messageCount ?? conv.messages.length;
              const archivedDate = new Date(
                conv.archivedAt ?? conv.updatedAt
              ).toLocaleDateString(locale, {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              });
              const modelLabel = getConvModelLabel(conv, ollamaLocalLabel);
              const withImg = hasConvImages(conv);
              const withDoc = hasConvDocuments(conv);

              return (
                <div
                  key={conv.id}
                  className="rounded-2xl border border-black/8 dark:border-white/8 bg-[var(--lumina-surface)]/75 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenArchivedConversation(conv.id);
                          onClose();
                        }}
                        className="text-left text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:text-[var(--lumina-accent-text)] transition-colors line-clamp-1"
                      >
                        {conv.title}
                      </button>

                      {/* Clean unboxed metadata (Zero-Pill Discipline) */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                        <span>{t('arch.archivedOn', { date: archivedDate })}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{modelLabel}</span>
                        {msgCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {msgCount === 1
                                ? t('archive.msgCountOne')
                                : t('archive.msgCountMany', { count: msgCount })}
                            </span>
                          </>
                        )}
                        {withImg && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{t('arch.imagesBadge')}</span>
                          </>
                        )}
                        {withDoc && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{t('arch.docsBadge')}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenArchivedConversation(conv.id);
                          onClose();
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{t('arch.openBtn')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRestoreConversation(conv.id)}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10 hover:bg-black/6 dark:hover:bg-white/8 text-[#1F1F1F] dark:text-[#E3E3E3]"
                        title={t('archive.restoreBtn')}
                        aria-label={`${t('archive.restoreBtn')}: ${conv.title}`}
                      >
                        <ArchiveRestore className="w-4 h-4" />
                      </button>

                      {onExportConversationPdf && (
                        <button
                          type="button"
                          onClick={() => onExportConversationPdf(conv.id)}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10 hover:bg-black/6 dark:hover:bg-white/8 text-[#1F1F1F] dark:text-[#E3E3E3]"
                          title={t('arch.exportPdfTitle')}
                          aria-label={`${t('arch.exportPdfTitle')}: ${conv.title}`}
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onExportConversation(conv.id)}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10 hover:bg-black/6 dark:hover:bg-white/8 text-[#1F1F1F] dark:text-[#E3E3E3]"
                        title={t('arch.exportMdTitle')}
                        aria-label={`${t('arch.exportMdTitle')}: ${conv.title}`}
                      >
                        <Download className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingDeleteConv(conv)}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 text-[#5F6368] dark:text-[#9AA0A6]"
                        title={t('archive.deleteBtn')}
                        aria-label={`${t('archive.deleteBtn')}: ${conv.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {snippet && (
                    <p className="text-xs text-[#444746] dark:text-[#C4C7C5] line-clamp-2 leading-relaxed">
                      {snippet}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </ResizableModalFrame>

      <ConfirmDialog
        isOpen={Boolean(pendingDeleteConv)}
        title={t('archive.deleteTitle')}
        description={
          pendingDeleteConv ? (
            <>
              <p>
                {t('arch.deleteConfirmBody', { title: pendingDeleteConv.title })}
              </p>
              <p>
                {isCloudSynced
                  ? t('arch.deleteCloudNote')
                  : t('arch.deleteLocalNote')}
              </p>
            </>
          ) : null
        }
        confirmLabel={t('archive.deleteConfirm')}
        onConfirm={() => {
          if (pendingDeleteConv) {
            onDeleteConversation(pendingDeleteConv.id);
          }
          setPendingDeleteConv(null);
        }}
        onCancel={() => setPendingDeleteConv(null)}
      />
    </div>
  );
};
