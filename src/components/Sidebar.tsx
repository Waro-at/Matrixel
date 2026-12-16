import { SeitenleisteSuchtreffer } from '../modules/chatNavigation/SeitenleisteSuchtreffer';
import { chatSprungBus, type TresorNachrichtenTreffer } from '../modules/chatNavigation/ChatSprungBus';
import { SidebarFileManagerPane } from "../modules/fileManager/SidebarFileManagerPane";
import { searchVaultOfflineChats, searchVaultOfflineDetailed } from '../services/localDiskVault';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  CopyPlus,
  Cpu,
  Download,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderX,
  LogOut,
  MessageSquare,
  MoreVertical,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type { CloudUser, Conversation, EngineProfile } from '../types/chat';
import { MATRIXEL_LOGO_PATH } from '../constants/avatars';
import { PWAInstallButton } from './PWAInstallButton';
import { ContextMenu, type ContextMenuState } from './ContextMenu';
import { ConfirmDialog } from './ConfirmDialog';
import { useTouchLongPress } from '../hooks/useLongPress';
import { isNativeApp } from '../services/secureKeyStore';
import { APP_FULL_VERSION } from '../version';
import { useTranslation } from '../i18n/LanguageContext';

const COLLAPSED_CATEGORIES_KEY = 'matrixel.collapsedCategories.v1';
const SIDEBAR_WIDTH_KEY = 'matrixel.sidebarWidth.v1';
const DEFAULT_SIDEBAR_WIDTH = 280;
const MIN_SIDEBAR_WIDTH = 240;
const MAX_SIDEBAR_WIDTH = 540;

interface SidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  isDesktopCollapsed: boolean;
  onToggleDesktopCollapse: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onNewChatInCategory: (category: string) => void;
  customCategories: string[];
  draftCategory?: string;
  onSetConversationCategory: (id: string, category?: string) => void;
  onCreateCategory: (name: string) => void;
  onRenameCategory: (oldName: string, newName: string) => void;
  onDeleteCategory: (name: string) => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onDeleteConversation: (id: string) => void;
  onTogglePinConversation: (id: string) => void;
  onToggleArchiveConversation: (id: string) => void;
  onDuplicateConversation: (id: string) => void;
  onExportConversation: (id: string) => void;
  onExportConversationJson?: (id: string) => void;
  onExportConversationPdf: (id: string) => void;
  onImportSingleChatJson?: (file: File, targetCategory?: string) => void;
  onOpenArchive: () => void;
  activeProfile: EngineProfile;
  onOpenSettings: (tab?: 'engines' | 'behavior' | 'data' | 'conference') => void;
  cloudUser: CloudUser | null;
  pendingVerificationUser?: CloudUser | null;
  cloudSyncAvailable?: boolean;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'paused' | 'error';
  cloudSyncError?: string | null;
  syncMode?: 'auto' | 'manual';
  onManualSync?: () => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  e2eeActive?: boolean;
  simpleMode?: boolean;
  workbenchModuleEnabled?: boolean;
  workbenchBadgeActive?: boolean;
  workbenchBlockCount?: number;
  onOpenWorkbenchForConversation?: (conversationId: string) => void;
  onUnlinkWorkbenchForConversation?: (conversationId: string) => void;
}

function groupUncategorizedByTime(items: Conversation[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  for (const item of items) {
    if (item.updatedAt >= startOfToday) {
      today.push(item);
    } else if (item.updatedAt >= startOfYesterday) {
      yesterday.push(item);
    } else if (item.updatedAt >= sevenDaysAgo) {
      week.push(item);
    } else {
      older.push(item);
    }
  }
  return { today, yesterday, week, older };
}

function loadCollapsedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_CATEGORIES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v) => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onCloseMobile,
  isDesktopCollapsed,
  onToggleDesktopCollapse,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onNewChatInCategory,
  customCategories,
  draftCategory,
  onSetConversationCategory,
  onCreateCategory,
  onRenameCategory,
  onDeleteCategory,
  onRenameConversation,
  onDeleteConversation,
  onTogglePinConversation,
  onToggleArchiveConversation,
  onDuplicateConversation,
  onExportConversation,
  onExportConversationJson,
  onExportConversationPdf,
  onImportSingleChatJson,
  onOpenArchive,
  activeProfile,
  onOpenSettings,
  cloudUser,
  pendingVerificationUser = null,
  cloudSyncAvailable = true,
  cloudSyncStatus,
  cloudSyncError,
  syncMode = 'auto',
  onManualSync,
  onSignInGoogle,
  onSignOutGoogle,
  e2eeActive = false,
  simpleMode = false,
  workbenchModuleEnabled = false,
  workbenchBadgeActive = false,
  workbenchBlockCount = 0,
  onOpenWorkbenchForConversation,
  onUnlinkWorkbenchForConversation,
}) => {
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const raw = Number(window.localStorage.getItem(SIDEBAR_WIDTH_KEY));
      return Number.isFinite(raw) && raw >= MIN_SIDEBAR_WIDTH && raw <= MAX_SIDEBAR_WIDTH
        ? Math.round(raw)
        : DEFAULT_SIDEBAR_WIDTH;
    } catch {
      return DEFAULT_SIDEBAR_WIDTH;
    }
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [hoverTooltip, setHoverTooltip] = useState<{
    text: string;
    subtext?: string;
    top: number;
    left: number;
  } | null>(null);
  const hoverTooltipTimerRef = React.useRef<number | null>(null);

  const clearHoverTooltip = React.useCallback(() => {
    if (hoverTooltipTimerRef.current !== null) {
      window.clearTimeout(hoverTooltipTimerRef.current);
      hoverTooltipTimerRef.current = null;
    }
    setHoverTooltip(null);
  }, []);

  useEffect(() => {
    return () => {
      if (hoverTooltipTimerRef.current !== null) {
        window.clearTimeout(hoverTooltipTimerRef.current);
      }
    };
  }, []);

  const scheduleHoverTooltip = React.useCallback(
    (e: React.PointerEvent<HTMLElement>, text: string, subtext?: string) => {
      if (e.pointerType === 'touch' || !text.trim()) return;
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      const parentAside = el.closest('aside');
      const asideRight = parentAside ? parentAside.getBoundingClientRect().right : rect.right;
      const left = Math.min(window.innerWidth - 260, Math.max(12, asideRight + 10));
      const top = Math.max(10, Math.min(window.innerHeight - 64, rect.top + rect.height / 2 - 16));
      if (hoverTooltipTimerRef.current !== null) {
        window.clearTimeout(hoverTooltipTimerRef.current);
      }
      hoverTooltipTimerRef.current = window.setTimeout(() => {
        setHoverTooltip({ text: text.trim(), subtext, top, left });
      }, 210);
    },
    []
  );
  const { locale, t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarViewMode, setSidebarViewMode] = useState<'chats' | 'files'>('chats');
  const [fileManagerJumpDir, setFileManagerJumpDir] = useState<string>('');
  const [fileJumpSeq, setFileJumpSeq] = useState<number>(0);

  useEffect(() => {
    const onOpenFiles = (ev: Event) => {
      const rel = (ev as CustomEvent<{ relPath?: string }>).detail?.relPath ?? '';
      setFileManagerJumpDir(rel);
      setFileJumpSeq((n) => n + 1);
      setSidebarViewMode('files');
      if (isDesktopCollapsed) {
        onToggleDesktopCollapse();
      }
    };
    window.addEventListener('matrixel:open-sidebar-files', onOpenFiles);
    return () => window.removeEventListener('matrixel:open-sidebar-files', onOpenFiles);
  }, [isDesktopCollapsed, onToggleDesktopCollapse]);
  const [vaultSearchHits, setVaultSearchHits] = useState<Set<string>>(() => new Set());
  const [vaultDetailedHits, setVaultDetailedHits] = useState<Record<string, TresorNachrichtenTreffer[]>>({});
  React.useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setVaultSearchHits((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }
    let cancelled = false;
    const tmr = window.setTimeout(() => {
      void Promise.all([searchVaultOfflineChats(q), searchVaultOfflineDetailed(q)]).then(([ids, detail]) => {
        if (!cancelled) {
          setVaultSearchHits(new Set(ids));
          setVaultDetailedHits(detail);
        }
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(tmr);
    };
  }, [searchQuery]);
  const [hebammeActiveSpot, setHebammeActiveSpot] = useState<string | null>(null);
  React.useEffect(() => {
    const onSpot = (e: Event) => setHebammeActiveSpot((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    convId?: string;
    categoryName?: string;
    state: ContextMenuState;
  } | null>(null);
  const [pendingDeleteConv, setPendingDeleteConv] = useState<Conversation | null>(null);

  // Folder / Category UI state
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(() =>
    loadCollapsedSet()
  );
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editCategoryName, setEditCategoryName] = useState('');
  const [pendingDeleteCategory, setPendingDeleteCategory] = useState<{
    name: string;
    chatCount: number;
  } | null>(null);
  const [folderPickerConv, setFolderPickerConv] = useState<Conversation | null>(null);
  const [folderPickerNewName, setFolderPickerNewName] = useState('');
  const [draggedConvId, setDraggedConvId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const longPressTargetRef = React.useRef<
    { kind: 'conv'; conv: Conversation } | { kind: 'category'; name: string } | { kind: 'newchat' } | null
  >(null);
  const singleChatImportInputRef = React.useRef<HTMLInputElement | null>(null);
  const importTargetCategoryRef = React.useRef<string | undefined>(undefined);
  const triggerSingleChatFilePicker = (targetCategory?: string) => {
    importTargetCategoryRef.current = targetCategory;
    if (singleChatImportInputRef.current) {
      singleChatImportInputRef.current.value = '';
      singleChatImportInputRef.current.click();
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(
        COLLAPSED_CATEGORIES_KEY,
        JSON.stringify(Array.from(collapsedCategories))
      );
    } catch {
      // Ignore storage errors
    }
  }, [collapsedCategories]);

  const activeConversations = useMemo(
    () => conversations.filter((c) => !c.archived),
    [conversations]
  );

  const allCategories = useMemo(() => {
    const byLower = new Map<string, string>();
    for (const cat of customCategories) {
      const clean = cat.trim().slice(0, 48);
      if (clean && !byLower.has(clean.toLowerCase())) {
        byLower.set(clean.toLowerCase(), clean);
      }
    }
    for (const conv of activeConversations) {
      const clean = conv.category?.trim().slice(0, 48);
      if (clean && !byLower.has(clean.toLowerCase())) {
        byLower.set(clean.toLowerCase(), clean);
      }
    }
    return Array.from(byLower.values()).sort((a, b) =>
      a.localeCompare(b, locale, { sensitivity: 'base' })
    );
  }, [customCategories, activeConversations, locale]);

  const archivedCount = useMemo(
    () => conversations.filter((c) => Boolean(c.archived)).length,
    [conversations]
  );

  const archivedSearchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return 0;
    return conversations.filter(
      (c) =>
        Boolean(c.archived) &&
        (c.title.toLowerCase().includes(q) ||
          Boolean(c.category?.toLowerCase().includes(q)) ||
          Boolean(c.lastMessagePreview?.toLowerCase().includes(q)) ||
          vaultSearchHits.has(c.id) || c.messages.some((m) => m.content.toLowerCase().includes(q)))
    ).length;
  }, [conversations, searchQuery, vaultSearchHits]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeConversations.map((conv) => ({ conv, snippet: null as string | null }));

    const results: Array<{ conv: Conversation; snippet: string | null }> = [];
    for (const c of activeConversations) {
      const titleMatch = c.title.toLowerCase().includes(q);
      const categoryMatch = Boolean(c.category?.toLowerCase().includes(q));
      const previewMatch = Boolean(c.lastMessagePreview?.toLowerCase().includes(q));
      const matchedMsg = c.messages.find(
        (m) =>
          m.content.toLowerCase().includes(q) ||
          m.attachments?.some((a) => a.name.toLowerCase().includes(q))
      );

      const vaultHit = vaultSearchHits.has(c.id);
      if (titleMatch || categoryMatch || previewMatch || matchedMsg || vaultHit) {
        let snippet: string | null = null;
        if (matchedMsg && matchedMsg.content) {
          const idx = matchedMsg.content.toLowerCase().indexOf(q);
          if (idx !== -1) {
            const start = Math.max(0, idx - 24);
            const end = Math.min(matchedMsg.content.length, idx + q.length + 48);
            const slice = matchedMsg.content.slice(start, end).replace(/\s+/g, ' ').trim();
            snippet = `${start > 0 ? '…' : ''}${slice}${end < matchedMsg.content.length ? '…' : ''}`;
          }
        } else if (previewMatch && c.lastMessagePreview) {
          snippet = c.lastMessagePreview;
        }
        results.push({ conv: c, snippet });
      }
    }
    return results;
  }, [activeConversations, searchQuery, vaultSearchHits]);

  const groupedData = useMemo(() => {
    const snippetById = new Map(filtered.map((item) => [item.conv.id, item.snippet]));
    const pinned: Conversation[] = [];
    const byCategory = new Map<string, Conversation[]>();
    for (const cat of allCategories) {
      byCategory.set(cat, []);
    }
    const uncategorized: Conversation[] = [];

    for (const { conv } of filtered) {
      if (simpleMode) {
        uncategorized.push(conv);
        continue;
      }
      if (conv.pinned) {
        pinned.push(conv);
        continue;
      }
      const cat = conv.category?.trim();
      if (cat) {
        const matchedCat =
          allCategories.find((c) => c.toLowerCase() === cat.toLowerCase()) ?? cat;
        const list = byCategory.get(matchedCat) ?? [];
        list.push(conv);
        byCategory.set(matchedCat, list);
      } else {
        uncategorized.push(conv);
      }
    }

    const timeGroups = groupUncategorizedByTime(uncategorized);
    return {
      pinned,
      byCategory,
      timeGroups,
      snippetById,
    };
  }, [filtered, allCategories, simpleMode]);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditTitle(conv.title);
  };

  const commitRename = (id: string) => {
    const trimmed = editTitle.trim();
    if (trimmed) {
      onRenameConversation(id, trimmed);
    }
    setEditingId(null);
  };

  const handleCommitNewCategory = () => {
    const clean = newCategoryName.trim().slice(0, 48);
    if (clean) {
      onCreateCategory(clean);
      setCollapsedCategories((prev) => {
        const next = new Set(prev);
        next.delete(clean);
        return next;
      });
    }
    setNewCategoryName('');
    setCreatingCategory(false);
  };

  const handleCommitRenameCategory = (oldName: string) => {
    const clean = editCategoryName.trim().slice(0, 48);
    if (clean && clean !== oldName) {
      onRenameCategory(oldName, clean);
      setCollapsedCategories((prev) => {
        if (!prev.has(oldName)) return prev;
        const next = new Set(prev);
        next.delete(oldName);
        next.add(clean);
        return next;
      });
    }
    setEditingCategory(null);
  };

  const requestDeleteCategory = (name: string) => {
    const chatCount = conversations.filter((c) => c.category === name).length;
    if (chatCount === 0) {
      onDeleteCategory(name);
    } else {
      setPendingDeleteCategory({ name, chatCount });
    }
  };

  const toggleCategoryCollapse = (name: string) => {
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const openConversationMenu = (
    conv: Conversation,
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet' = 'auto'
  ) => {
    const msgTotal = conv.messageCount ?? conv.messages.length;
    const msgLabel =
      msgTotal === 1
        ? t('archive.msgCountOne')
        : t('archive.msgCountMany', { count: msgTotal });
    const folderLabel =
      !simpleMode && conv.category
        ? t('sidebar.folderBadge', { folder: conv.category })
        : '';
    setContextMenu({
      convId: conv.id,
      state: {
        x,
        y,
        mode,
        title: conv.title,
        subtitle:
          msgTotal > 0
            ? `${msgLabel}${folderLabel ? ` · ${folderLabel}` : ''}`
            : folderLabel || t('sidebar.conversationFallback'),
        items: simpleMode
          ? [
              {
                id: 'rename',
                label: t('contextMenu.rename'),
                icon: <Pencil className="w-4 h-4" />,
                onSelect: () => startRename(conv),
              },
              {
                id: 'delete',
                label: t('contextMenu.delete'),
                icon: <Trash2 className="w-4 h-4" />,
                destructive: true,
                dividerBefore: true,
                onSelect: () => setPendingDeleteConv(conv),
              },
            ]
          : [
              {
                id: 'pin',
                label: conv.pinned ? t('contextMenu.unpin') : t('contextMenu.pin'),
                icon: conv.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />,
                onSelect: () => onTogglePinConversation(conv.id),
              },
              {
                id: 'move-folder',
                label: conv.category
                  ? t('sidebar.changeFolderMenu')
                  : t('sidebar.moveToFolderMenu'),
                hint: conv.category,
                icon: <FolderInput className="w-4 h-4" />,
                onSelect: () => {
                  setFolderPickerNewName('');
                  setFolderPickerConv(conv);
                },
              },
              ...(conv.category
                ? [
                    {
                      id: 'remove-folder',
                      label: t('sidebar.removeFromFolderMenu', { folder: conv.category }),
                      icon: <FolderX className="w-4 h-4" />,
                      onSelect: () => onSetConversationCategory(conv.id, undefined),
                    },
                  ]
                : []),
              {
                id: 'rename',
                label: t('contextMenu.rename'),
                icon: <Pencil className="w-4 h-4" />,
                onSelect: () => startRename(conv),
              },
              {
                id: 'duplicate',
                label: t('contextMenu.duplicate'),
                icon: <CopyPlus className="w-4 h-4" />,
                onSelect: () => onDuplicateConversation(conv.id),
              },
              {
                id: 'archive',
                label: conv.archived ? t('contextMenu.unarchive') : t('contextMenu.archive'),
                icon: <Archive className="w-4 h-4" />,
                onSelect: () => onToggleArchiveConversation(conv.id),
              },
              {
                id: 'export-pdf',
                label: t('contextMenu.exportPdf'),
                icon: <FileText className="w-4 h-4" />,
                onSelect: () => onExportConversationPdf(conv.id),
              },
              ...(onExportConversationJson
                ? [
                    {
                      id: 'export-json',
                      label: 'Als Chat-Datei (.json) exportieren',
                      icon: <Download className="w-4 h-4" />,
                      onSelect: () => onExportConversationJson(conv.id),
                    },
                  ]
                : []),
              {
                id: 'export',
                label: t('sidebar.exportMarkdownMenu'),
                icon: <Download className="w-4 h-4" />,
                onSelect: () => onExportConversation(conv.id),
              },
              {
                id: 'delete',
                label: t('contextMenu.delete'),
                icon: <Trash2 className="w-4 h-4" />,
                destructive: true,
                dividerBefore: true,
                onSelect: () => setPendingDeleteConv(conv),
              },
            ],
      },
    });
  };

  const openCategoryMenu = (
    name: string,
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet' = 'auto'
  ) => {
    const count = activeConversations.filter((c) => c.category === name).length;
    setContextMenu({
      categoryName: name,
      state: {
        x,
        y,
        mode,
        title: name,
        subtitle: t('sidebar.folderMenuSubtitle', { count }),
        items: [
          {
            id: 'new-in-folder',
            label: t('sidebar.newChatInThisFolder'),
            icon: <Plus className="w-4 h-4" />,
            onSelect: () => {
              onNewChatInCategory(name);
              onCloseMobile();
            },
          },
          ...(onImportSingleChatJson
            ? [
                {
                  id: 'import-in-folder',
                  label: 'Chat hierher importieren (.json)…',
                  icon: <Upload className="w-4 h-4" />,
                  onSelect: () => triggerSingleChatFilePicker(name),
                },
              ]
            : []),
          {
            id: 'rename-folder',
            label: t('sidebar.renameFolderMenu'),
            icon: <Pencil className="w-4 h-4" />,
            onSelect: () => {
              setEditingCategory(name);
              setEditCategoryName(name);
            },
          },
          {
            id: 'delete-folder',
            label: t('sidebar.deleteFolderMenu'),
            icon: <Trash2 className="w-4 h-4" />,
            destructive: true,
            dividerBefore: true,
            onSelect: () => requestDeleteCategory(name),
          },
        ],
      },
    });
  };

  const openNewChatMenu = (
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet' = 'auto'
  ) => {
    setContextMenu({
      state: {
        x,
        y,
        mode,
        title: t('sidebar.newChat'),
        subtitle: 'Neuen Chat starten oder Datei importieren',
        items: [
          {
            id: 'new-empty-chat',
            label: t('sidebar.newChat'),
            icon: <Plus className="w-4 h-4" />,
            onSelect: () => {
              onNewChat();
              onCloseMobile();
            },
          },
          ...(onImportSingleChatJson
            ? [
                {
                  id: 'import-single-chat-json',
                  label: 'Chat importieren (.json → Neuer Chat)…',
                  icon: <Upload className="w-4 h-4" />,
                  onSelect: () => triggerSingleChatFilePicker(undefined),
                },
              ]
            : []),
        ],
      },
    });
  };

  const { handlers: longPressHandlers, consumeLongPress } = useTouchLongPress((point) => {
    const target = longPressTargetRef.current;
    if (!target) return;
    if (target.kind === 'conv') {
      openConversationMenu(target.conv, point.x, point.y, 'sheet');
    } else if (target.kind === 'newchat') {
      openNewChatMenu(point.x, point.y, 'sheet');
    } else {
      openCategoryMenu(target.name, point.x, point.y, 'sheet');
    }
  });

  const renderConversationRow = (conv: Conversation, options?: { showFolderBadge?: boolean }) => {
    const isActive = conv.id === activeConversationId;
    const isEditing = editingId === conv.id;
    const isMenuOpenForThis = contextMenu?.convId === conv.id;
    const snippet = groupedData.snippetById.get(conv.id);
    const activeQuery = searchQuery.trim();
    const messageHits: TresorNachrichtenTreffer[] = activeQuery.length >= 2
      ? (() => {
          const localHits: TresorNachrichtenTreffer[] = [];
          const ql = activeQuery.toLowerCase();
          conv.messages.forEach((m, idx) => {
            const pos = m.content.toLowerCase().indexOf(ql);
            if (pos !== -1 && localHits.length < 10) {
              const s = Math.max(0, pos - 22);
              const e = Math.min(m.content.length, pos + ql.length + 46);
              const slice = m.content.slice(s, e).replace(/\s+/g, ' ').trim();
              localHits.push({
                msgId: m.id,
                msgIndex: idx,
                role: m.role,
                snippet: (s > 0 ? '…' : '') + slice + (e < m.content.length ? '…' : ''),
              });
            }
          });
          return localHits.length > 0 ? localHits : (vaultDetailedHits[conv.id] || []);
        })()
      : [];

    return (
      <React.Fragment key={conv.id}>
      <div data-mx-row="chat"
        draggable={!isEditing && !simpleMode}
        onDragStart={(e) => {
          if (isEditing) return;
          setDraggedConvId(conv.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', conv.id);
        }}
        onDragEnd={() => {
          setDraggedConvId(null);
          setDragOverTarget(null);
        }}
        onContextMenu={(e) => {
          if (isEditing) return;
          e.preventDefault();
          openConversationMenu(conv, e.clientX, e.clientY, 'auto');
        }}
        onPointerDown={(e) => {
          if (isEditing) return;
          longPressTargetRef.current = { kind: 'conv', conv };
          longPressHandlers.onPointerDown(e);
        }}
        onPointerMove={longPressHandlers.onPointerMove}
        onPointerUp={longPressHandlers.onPointerUp}
        onPointerCancel={longPressHandlers.onPointerCancel}
        className={`group flex items-center gap-1 rounded-xl px-2 transition-colors ${
          draggedConvId === conv.id ? 'opacity-50' : ''
        } ${
          isMenuOpenForThis
            ? 'bg-[var(--lumina-accent-soft)]/80 text-[var(--lumina-accent-soft-fg)] ring-1 ring-[var(--lumina-accent)]/40'
            : isActive
            ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
            : 'text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/6'
        }`}
      >
        {isEditing ? (
          <div className="flex flex-1 items-center gap-1 py-1.5 px-1">
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(conv.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
              autoFocus
              style={{ backgroundColor: "var(--mx-input-bg, var(--mx-card-bg))", color: "var(--mx-input-fg, var(--mx-card-fg))", borderColor: "var(--lumina-accent)" }} className="mx-input flex-1 min-w-0 rounded-xl border px-2.5 py-1 text-sm focus:outline-none"
            />
            <button
              type="button"
              onClick={() => commitRename(conv.id)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
              aria-label={t('common.save')}
              title={t('common.save')}
            >
              <Check className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onPointerEnter={(e) =>
                scheduleHoverTooltip(
                  e,
                  conv.title,
                  conv.category ? t('sidebar.folderBadge', { folder: conv.category }) : undefined
                )
              }
              onPointerLeave={clearHoverTooltip}
              onPointerDown={clearHoverTooltip}
              onClick={() => {
                clearHoverTooltip();
                if (consumeLongPress()) return;
                onSelectConversation(conv.id);
                onCloseMobile();
              }}
              className="flex-1 min-w-0 min-h-[42px] flex items-center gap-2.5 px-2 py-1.5 text-left"
            >
              {conv.pinned ? (
                <Pin className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
              ) : (
                <MessageSquare className="w-4 h-4 shrink-0 opacity-70" />
              )}
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 break-words leading-snug text-[13px] sm:text-sm font-medium">{conv.title}</div>
                {options?.showFolderBadge && conv.category && (
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                    <Folder className="w-3 h-3 shrink-0 opacity-80" />
                    <span className="truncate">{conv.category}</span>
                  </div>
                )}
                {snippet && (
                  <div className="truncate text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                    {snippet}
                  </div>
                )}
              </div>
            </button>

            {((workbenchModuleEnabled && Boolean(conv.workbenchLinked) && !/^(kopie von|copy of|rettung)\b/i.test(conv.title.trim())) || (hebammeActiveSpot === 'main-sb-wbbadge' && conv.id === (activeConversationId || activeConversations[0]?.id) && !activeConversations.some((c) => workbenchModuleEnabled && Boolean(c.workbenchLinked) && !/^(kopie von|copy of|rettung)\b/i.test(c.title.trim())))) && (
                <button
                  data-hebamme-spot="main-sb-wbbadge"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onOpenWorkbenchForConversation) {
                      onOpenWorkbenchForConversation(conv.id);
                    } else {
                      onSelectConversation(conv.id);
                    }
                    onCloseMobile();
                  }}
                  className="shrink-0 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold font-mono tabular-nums text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
                  title={
                    (typeof conv.workbenchBlockCount === 'number' ? conv.workbenchBlockCount : workbenchBlockCount) > 0
                      ? t('sidebar.wbBadgeTitleCount', { count: typeof conv.workbenchBlockCount === 'number' ? conv.workbenchBlockCount : workbenchBlockCount })
                      : t('sidebar.wbBadgeTitleDefault')
                  }
                  aria-label={t('sidebar.wbBadgeAria')}
                >
                  <Wrench className="w-3.5 h-3.5 shrink-0" />
                  {(typeof conv.workbenchBlockCount === 'number' ? conv.workbenchBlockCount : (conv.id === activeConversationId ? workbenchBlockCount : 0)) > 0 && (
                    <span>{typeof conv.workbenchBlockCount === 'number' ? conv.workbenchBlockCount : workbenchBlockCount}</span>
                  )}
                </button>
              )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                openConversationMenu(conv, rect.right - 12, rect.bottom + 4, 'auto');
              }}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg transition-opacity shrink-0 hover:bg-black/8 dark:hover:bg-white/10 ${
                isMenuOpenForThis
                  ? 'opacity-100'
                  : 'opacity-75 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100'
              }`}
              title={t('sidebar.chatOptionsTitle')}
              aria-label={t('sidebar.openMenuAria')}
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
      {activeQuery.length >= 2 && messageHits.length > 0 && (
        <SeitenleisteSuchtreffer
          hits={messageHits}
          query={activeQuery}
          onJumpToHit={(hit) => {
            onSelectConversation(conv.id);
            onCloseMobile();
            window.setTimeout(() => {
              chatSprungBus.springeZuNachricht({
                conversationId: conv.id,
                messageId: hit.msgId,
                messageIndex: hit.msgIndex,
                highlightQuery: activeQuery,
              });
            }, 60);
          }}
        />
      )}
      </React.Fragment>
    );
  };

  const renderGroup = (label: string, list: Conversation[], showFolderBadge = false) => {
    if (list.length === 0) return null;
    return (
      <div className="mb-4">
        <div className="px-3 pb-1.5 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
          {label}
        </div>
        <div className="space-y-0.5">
          {list.map((conv) => renderConversationRow(conv, { showFolderBadge }))}
        </div>
      </div>
    );
  };

  const isSearching = Boolean(searchQuery.trim());
  const draggedConv = draggedConvId
    ? activeConversations.find((c) => c.id === draggedConvId)
    : undefined;
  const hasAnyUncategorized =
    groupedData.timeGroups.today.length > 0 ||
    groupedData.timeGroups.yesterday.length > 0 ||
    groupedData.timeGroups.week.length > 0 ||
    groupedData.timeGroups.older.length > 0;

  const displayProfileName =
    activeProfile.provider === 'none'
      ? t('common.noAi')
      : activeProfile.provider === 'gemini' || activeProfile.name === 'Cloud KI'
      ? t('common.cloudAi')
      : activeProfile.name === 'Ollama (Lokal)'
      ? t('common.ollamaLocal')
      : activeProfile.name === 'Lokale KI'
      ? t('common.localAi')
      : activeProfile.name;

  const sidebarContent = (
    <div data-mx-panel="left" className="mx-sidebar flex h-full flex-col bg-[var(--lumina-surface)] border-r border-black/8 dark:border-white/8 select-none">
      {/* Header */}
      <div style={(typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent)) ? { paddingTop: "max(2rem, calc(env(safe-area-inset-top, 0px) + 0.5rem))" } : undefined} className="flex items-center justify-between px-3 pt-3 pb-2 shrink-0">
        <div className="flex items-center gap-2.5 px-2">
          <img
            src={MATRIXEL_LOGO_PATH}
            alt="Matrixel Logo"
            className="w-8 h-8 rounded-full object-cover border-2 border-amber-400/70 shadow-sm shrink-0 bg-[#0f172a]"
          />
          <span className="font-display text-base font-semibold tracking-tight text-[#1F1F1F] dark:text-[#E3E3E3] whitespace-nowrap">
            Matrixel
          </span>
        </div>

        <button data-hebamme-spot="main-sb-collapse"
          type="button"
          onClick={onToggleDesktopCollapse}
          className="hidden lg:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
          title={t('sidebar.collapseSidebar')}
          aria-label={t('sidebar.collapseSidebar')}
        >
          <PanelLeftClose className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8"
          aria-label={t('sidebar.closeSidebar')}
          title={t('sidebar.closeSidebar')}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Doppel-Herz: [ 💬 Chats | 📁 Dateien ] — nur auf Tablet/PC/Pi (>= 768px), Handy bleibt schlank! */}
      <div className="hidden md:block px-3 pt-1.5 pb-1 shrink-0">
        <div className="grid grid-cols-2 rounded-2xl p-1 bg-black/[0.045] dark:bg-white/[0.06] border border-black/6 dark:border-white/8">
          <button
            type="button"
            onClick={() => setSidebarViewMode('chats')}
            className={`py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
              sidebarViewMode === 'chats'
                ? 'bg-[var(--lumina-surface,#ffffff)] text-[#1F1F1F] dark:text-white shadow-xs'
                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Chats</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarViewMode('files')}
            className={`py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
              sidebarViewMode === 'files'
                ? 'bg-[var(--lumina-surface,#ffffff)] text-[#1F1F1F] dark:text-white shadow-xs'
                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-white'
            }`}
          >
            <Folder className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
            <span>Dateien</span>
          </button>
        </div>
      </div>

      {sidebarViewMode === 'files' ? (
        <SidebarFileManagerPane
          key={`fm-${fileJumpSeq}`} initialRelPath={fileManagerJumpDir}
          onOpenWorkspaceSettings={() => {
            onOpenSettings('data');
            onCloseMobile();
          }}
        />
      ) : (
        <>
      {/* New Chat Button (Linksklick: Neuer Chat · Rechtsklick / Long-Press: Kontextmenü mit Chat-Import) */}
      <div className="px-3 py-2 shrink-0">
        <input
          ref={singleChatImportInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && onImportSingleChatJson) {
              onImportSingleChatJson(file, importTargetCategoryRef.current);
              onCloseMobile();
            }
            e.target.value = '';
          }}
        />
        <div className="group relative flex items-center">
          <button data-hebamme-spot="main-sb-newchat"
            type="button"
            onClick={() => {
              if (consumeLongPress()) return;
              onNewChat();
              onCloseMobile();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openNewChatMenu(e.clientX, e.clientY, 'cursor');
            }}
            onPointerDown={(e) => {
              longPressTargetRef.current = { kind: 'newchat' };
              longPressHandlers.onPointerDown(e);
            }}
            onPointerMove={longPressHandlers.onPointerMove}
            onPointerUp={longPressHandlers.onPointerUp}
            onPointerCancel={longPressHandlers.onPointerCancel}
            title={`${t('sidebar.newChat')} (Rechtsklick: Chat-Datei .json importieren)`}
            className="w-full min-h-[44px] flex items-center gap-2.5 rounded-2xl bg-[var(--lumina-accent-soft)] group-hover:bg-[var(--lumina-accent-soft-hover)] pl-4 pr-11 py-2.5 text-sm font-medium text-[var(--lumina-accent-soft-fg)] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t('sidebar.newChat')}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              openNewChatMenu(rect.right - 12, rect.bottom + 4, 'auto');
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openNewChatMenu(e.clientX, e.clientY, 'cursor');
            }}
            className={`absolute right-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-full text-[var(--lumina-accent-soft-fg)] hover:bg-black/8 dark:hover:bg-white/12 transition-opacity ${
              Boolean(contextMenu && !contextMenu.convId && !contextMenu.categoryName)
                ? 'opacity-100'
                : 'opacity-75 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 focus-visible:opacity-100'
            }`}
            title="Optionen & Chat-Datei (.json) importieren"
            aria-label={t('sidebar.openMenuAria')}
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="px-3 pb-2 shrink-0">
        <div data-hebamme-spot="main-sb-search" className="relative flex items-center rounded-xl">
          <Search className="w-4 h-4 absolute left-3 text-[#5F6368] dark:text-[#9AA0A6] pointer-events-none" />
          <input
            type="search"
            name="matrixel-sidebar-chat-search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-lpignore="true"
            data-1p-ignore="true"
            data-form-type="other"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchQuery) {
                setSearchQuery('');
              }
            }}
            placeholder={t('sidebar.searchPlaceholderFull')}
            aria-label={t('sidebar.searchAria')}
            className="w-full min-h-[44px] rounded-xl bg-[var(--lumina-bg)]/80 border border-black/8 dark:border-white/8 pl-9 pr-9 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368] dark:placeholder:text-[#9AA0A6] focus:outline-none focus:border-[var(--lumina-accent)] [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-1 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/8 dark:hover:bg-white/10"
              aria-label={t('sidebar.clearSearch')}
              title={t('sidebar.clearSearch')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {isSearching && activeConversations.length > 0 && (
          <div className="mt-1.5 px-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
            {t('sidebar.searchHitsCount', { count: filtered.length })}
          </div>
        )}
      </div>

      {/* Scrollable Conversation List + Scrollable Bottom Actions */}
      <div className="flex-1 overflow-y-auto flex flex-col px-2 py-2">
        <div className="flex-1 rounded-xl" data-hebamme-spot="main-sb-folders">
          {/* Pinned Conversations */}
          {!simpleMode && renderGroup(t('sidebar.pinnedSection'), groupedData.pinned, true)}

          {/* Folders / Categories Section */}
          {!simpleMode && (!isSearching || allCategories.some((cat) => (groupedData.byCategory.get(cat)?.length ?? 0) > 0)) && (
            <div className="mb-4">
              <div className="px-3 pb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('sidebar.foldersTitle')}{allCategories.length > 0 ? ` (${allCategories.length})` : ''}
                </span>
                {!isSearching && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingCategory((prev) => !prev);
                      setNewCategoryName('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
                    title={t('sidebar.createFolderTitle')}
                    aria-label={t('sidebar.createFolderTitle')}
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>{t('sidebar.newShort')}</span>
                  </button>
                )}
              </div>

              {creatingCategory && !isSearching && (
                <div className="px-2 pb-2">
                  <div className="flex items-center gap-1 rounded-xl bg-[var(--lumina-bg)] border border-[var(--lumina-accent)] px-2 py-1">
                    <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value.slice(0, 48))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitNewCategory();
                        if (e.key === 'Escape') {
                          setCreatingCategory(false);
                          setNewCategoryName('');
                        }
                      }}
                      placeholder={t('sidebar.folderPlaceholder')}
                      maxLength={48}
                      autoFocus
                      className="flex-1 min-w-0 bg-transparent text-xs text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCommitNewCategory}
                      className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-[var(--lumina-accent-text)]"
                      aria-label={t('common.save')}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingCategory(false);
                        setNewCategoryName('');
                      }}
                      className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-[#5F6368]"
                      aria-label={t('common.cancel')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {allCategories.length === 0 && !creatingCategory ? (
                <div className="px-3 py-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] opacity-80">
                  {t('sidebar.emptyFoldersHint')}
                </div>
              ) : (
                <div className="space-y-1">
                  {allCategories.map((catName) => {
                    const folderChats = groupedData.byCategory.get(catName) ?? [];
                    if (isSearching && folderChats.length === 0) return null;

                    const isCollapsed = !isSearching && collapsedCategories.has(catName);
                    const isEditingThis = editingCategory === catName;
                    const isDragTarget = dragOverTarget === `folder:${catName}`;
                    const isDraftSelected = draftCategory === catName;
                    const isMenuOpenForFolder = contextMenu?.categoryName === catName;

                    return (
                      <div key={catName} className="space-y-0.5">
                        <div
                          onDragOver={(e) => {
                            if (!draggedConvId) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverTarget !== `folder:${catName}`) {
                              setDragOverTarget(`folder:${catName}`);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverTarget === `folder:${catName}`) {
                              setDragOverTarget(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const convId = e.dataTransfer.getData('text/plain') || draggedConvId;
                            setDragOverTarget(null);
                            setDraggedConvId(null);
                            if (convId) {
                              onSetConversationCategory(convId, catName);
                              setCollapsedCategories((prev) => {
                                const next = new Set(prev);
                                next.delete(catName);
                                return next;
                              });
                            }
                          }}
                          onContextMenu={(e) => {
                            if (isEditingThis) return;
                            e.preventDefault();
                            openCategoryMenu(catName, e.clientX, e.clientY, 'auto');
                          }}
                          onPointerDown={(e) => {
                            if (isEditingThis) return;
                            longPressTargetRef.current = { kind: 'category', name: catName };
                            longPressHandlers.onPointerDown(e);
                          }}
                          onPointerMove={longPressHandlers.onPointerMove}
                          onPointerUp={longPressHandlers.onPointerUp}
                          onPointerCancel={longPressHandlers.onPointerCancel}
                          data-mx-row="folder"
                          className={`mx-card group flex items-center gap-1 px-2 py-1 transition-colors ${
                            isDragTarget
                              ? 'bg-[var(--lumina-accent-soft)] ring-2 ring-[var(--lumina-accent)] text-[var(--lumina-accent-soft-fg)]'
                              : isMenuOpenForFolder
                              ? 'bg-[var(--lumina-accent-soft)]/70 text-[var(--lumina-accent-soft-fg)] ring-1 ring-[var(--lumina-accent)]/40'
                              : isDraftSelected
                              ? 'bg-[var(--lumina-accent-soft)]/50 text-[var(--lumina-accent-soft-fg)]'
                              : 'text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/6'
                          }`}
                        >
                          {isEditingThis ? (
                            <div data-mx-row="folder" className="flex flex-1 items-center gap-1 py-1 px-1">
                              <input
                                type="text"
                                value={editCategoryName}
                                onChange={(e) => setEditCategoryName(e.target.value.slice(0, 48))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleCommitRenameCategory(catName);
                                  if (e.key === 'Escape') setEditingCategory(null);
                                }}
                                maxLength={48}
                                autoFocus
                                className="flex-1 min-w-0 rounded-lg bg-[var(--lumina-bg)] text-[#1F1F1F] dark:text-[#E3E3E3] border border-[var(--lumina-accent)] px-2 py-1 text-xs focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleCommitRenameCategory(catName)}
                                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
                                aria-label={t('common.save')}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  if (consumeLongPress()) return;
                                  toggleCategoryCollapse(catName);
                                }}
                                className="flex-1 min-w-0 min-h-[38px] flex items-center gap-2 px-1.5 py-1 text-left"
                                aria-expanded={!isCollapsed}
                              >
                                {isCollapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#5F6368] dark:text-[#9AA0A6]" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#5F6368] dark:text-[#9AA0A6]" />
                                )}
                                {isCollapsed ? (
                                  <Folder className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
                                ) : (
                                  <FolderOpen className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
                                )}
                                <span onPointerEnter={(e) => scheduleHoverTooltip(e, catName)} onPointerLeave={clearHoverTooltip} className="truncate text-xs font-semibold flex-1">
                                  {catName}
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
                                  {folderChats.length}
                                </span>
                              </button>

                              <button
                                type="button"
                                data-mx-ghost="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNewChatInCategory(catName);
                                  onCloseMobile();
                                }}
                                className="mx-icon-ghost mx-cmp-icon w-6 h-6 flex items-center justify-center p-0 opacity-75 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 hover:bg-black/8 dark:hover:bg-white/10 text-[#5F6368] dark:text-[#9AA0A6] transition-opacity shrink-0"
                                title={t('sidebar.newChatInFolderTitle', { folder: catName })}
                                aria-label={t('sidebar.newChatInFolderTitle', { folder: catName })}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                data-mx-ghost="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  openCategoryMenu(catName, rect.right - 12, rect.bottom + 4, 'auto');
                                }}
                                className={`mx-icon-ghost mx-cmp-icon w-6 h-6 flex items-center justify-center p-0 transition-opacity shrink-0 hover:bg-black/8 dark:hover:bg-white/10 text-[#5F6368] dark:text-[#9AA0A6] ${
                                  isMenuOpenForFolder
                                    ? 'opacity-100'
                                    : 'opacity-75 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100'
                                }`}
                                title={t('sidebar.folderOptionsTitle', { folder: catName })}
                                aria-label={t('sidebar.folderOptionsTitle', { folder: catName })}
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>

                        {!isCollapsed && (
                          <div className="pl-3 ml-3 border-l border-black/8 dark:border-white/10 space-y-0.5">
                            {folderChats.length === 0 ? (
                              <div className="px-3 py-1.5 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] italic">
                                {t('sidebar.folderEmptyDropHint')}
                              </div>
                            ) : (
                              folderChats.map((conv) => renderConversationRow(conv))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Uncategorized / Regular Chats */}
          {!simpleMode && draggedConv?.category && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverTarget !== 'uncategorized') {
                  setDragOverTarget('uncategorized');
                }
              }}
              onDragLeave={() => {
                if (dragOverTarget === 'uncategorized') {
                  setDragOverTarget(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const convId = e.dataTransfer.getData('text/plain') || draggedConvId;
                setDragOverTarget(null);
                setDraggedConvId(null);
                if (convId) {
                  onSetConversationCategory(convId, undefined);
                }
              }}
              className={`mx-2 mb-3 rounded-xl border-2 border-dashed px-3 py-2 text-center text-[11px] font-medium transition-colors ${
                dragOverTarget === 'uncategorized'
                  ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[var(--lumina-accent-soft-fg)]'
                  : 'border-black/15 dark:border-white/15 text-[#5F6368] dark:text-[#9AA0A6]'
              }`}
            >
              {t('sidebar.dropToRemoveFolder')}
            </div>
          )}

          {activeConversations.length === 0 ? (
            <div className="px-3 py-4 text-xs text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
              {!simpleMode && archivedCount > 0
                ? t('sidebar.allInArchiveHint')
                : simpleMode
                ? t('sidebar.emptySimpleHint')
                : t('sidebar.emptyFullHint')}
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-4 space-y-2 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
              <p>{t('sidebar.noActiveMatches', { query: searchQuery.trim() })}</p>
              {archivedSearchHits > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenArchive();
                    onCloseMobile();
                  }}
                  className="block text-[var(--lumina-accent-text)] font-medium hover:underline"
                >
                  {t('sidebar.showArchiveMatches', { count: archivedSearchHits })}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[var(--lumina-accent-text)] font-medium hover:underline"
              >
                {t('sidebar.clearSearch')}
              </button>
            </div>
          ) : (
            <>
              {!simpleMode && allCategories.length > 0 && hasAnyUncategorized && (
                <div className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[#5F6368] dark:text-[#9AA0A6] opacity-75">
                  {t('sidebar.moreChatsHeader')}
                </div>
              )}
              {renderGroup(t('sidebar.groupToday'), groupedData.timeGroups.today)}
              {renderGroup(t('sidebar.groupYesterday'), groupedData.timeGroups.yesterday)}
              {renderGroup(t('sidebar.groupLast7Days'), groupedData.timeGroups.week)}
              {renderGroup(t('sidebar.groupOlder'), groupedData.timeGroups.older)}
              {archivedSearchHits > 0 && (
                <div className="px-3 pt-1 pb-3">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenArchive();
                      onCloseMobile();
                    }}
                    className="text-xs font-medium text-[var(--lumina-accent-text)] hover:underline"
                  >
                    {t('sidebar.viewArchiveMatchesPlus', { count: archivedSearchHits })}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Scrollable Footer Menu Items (scroll down past chats to reach them) */}
        <div className="mt-4 pt-3 px-1 border-t border-black/8 dark:border-white/8 space-y-1 pb-safe">
          {(!simpleMode || hebammeActiveSpot === 'main-sb-archive') && (
            <button data-hebamme-spot="main-sb-archive"
              type="button"
              onClick={() => {
                onOpenArchive();
                onCloseMobile();
              }}
              className="w-full min-h-[44px] flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/6 dark:hover:bg-white/6 transition-colors"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Archive className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
                <span className="text-xs font-medium truncate">{t('sidebar.smartArchive')}</span>
              </span>
              {archivedCount > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
                  {archivedCount}
                </span>
              )}
            </button>
          )}

          {!simpleMode && <PWAInstallButton />}

          <div data-hebamme-spot="main-sb-sync" className="rounded-xl">
          {cloudUser ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1 rounded-xl px-2 py-1 hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                <button
                  type="button"
                  onClick={() => {
                    onOpenSettings('data');
                    onCloseMobile();
                  }}
                  title={cloudSyncError || undefined}
                  className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2.5 px-1 text-left"
                >
                  <Cloud
                    className={`w-4 h-4 shrink-0 ${
                      cloudSyncStatus === 'error'
                        ? 'text-rose-500'
                        : cloudSyncStatus === 'paused'
                        ? 'text-amber-500'
                        : cloudSyncStatus === 'syncing'
                        ? 'text-[var(--lumina-accent-text)] animate-pulse'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                      <span className="truncate">
                        {cloudSyncStatus === 'syncing'
                          ? t('sidebar.syncSyncing')
                          : cloudSyncStatus === 'paused'
                          ? t('sidebar.syncPausedLocalFirst')
                          : cloudSyncStatus === 'error'
                          ? t('sidebar.syncError')
                          : syncMode === 'manual'
                          ? t('sidebar.syncManualMode')
                          : t('sidebar.syncActive')}
                      </span>
                      {e2eeActive && (
                        <span
                          className="shrink-0 inline-flex items-center rounded bg-emerald-500/15 border border-emerald-500/30 px-1 py-0.5 text-[9px] leading-none font-semibold text-emerald-700 dark:text-emerald-300"
                          title={t('sidebar.e2eeBadgeTitle')}
                        >
                          🛡️ E2EE
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                      {cloudUser.email || cloudUser.displayName || t('sidebar.signedInFallback')}
                    </div>
                  </div>
                </button>
                {onManualSync && (
                  <button
                    type="button"
                    onClick={onManualSync}
                    disabled={cloudSyncStatus === 'syncing'}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-50"
                    title={t('sidebar.syncNowTitle')}
                    aria-label={t('sidebar.syncNowTitle')}
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        cloudSyncStatus === 'syncing' ? 'animate-spin text-[var(--lumina-accent-text)]' : ''
                      }`}
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOutGoogle}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/8 dark:hover:bg-white/10"
                  title={t('sidebar.signOutCloudTitle')}
                  aria-label={t('sidebar.signOutCloudTitle')}
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
              {cloudSyncError && (
                <div
                  className="rounded-xl bg-rose-500/12 border border-rose-500/20 px-2.5 py-2 text-[11px] leading-snug text-rose-700 dark:text-rose-300 break-words"
                  title={cloudSyncError}
                >
                  {cloudSyncError}
                </div>
              )}
            </div>
          ) : pendingVerificationUser ? (
            <div className="flex items-center gap-1 rounded-xl border border-amber-500/25 bg-amber-500/10 px-2 py-1">
              <button
                type="button"
                onClick={() => {
                  onSignInGoogle();
                  onCloseMobile();
                }}
                className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2.5 px-1 text-left"
              >
                <Cloud className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                    {t('settings.simple.verifyEmail')}
                  </div>
                  <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                    {pendingVerificationUser.email || t('sidebar.openInboxLink')}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={onSignOutGoogle}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/8 dark:hover:bg-white/10"
                title={t('auth.signOut')}
                aria-label={t('auth.signOut')}
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : cloudSyncAvailable ? (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  onOpenSettings('data');
                  onCloseMobile();
                }}
                className="w-full min-h-[44px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/6 dark:hover:bg-white/6 transition-colors"
              >
                <CloudOff className="w-4 h-4 shrink-0 text-[#5F6368] dark:text-[#9AA0A6]" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">🌐 Verbindungen & Heim-Server</div>
                  <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                    🍓 Matrixel-Server, Tailscale oder Cloud wählen
                  </div>
                </div>
              </button>
              {cloudSyncError && (
                <div className="rounded-xl bg-rose-500/12 border border-rose-500/20 px-2.5 py-2 text-[11px] leading-snug text-rose-700 dark:text-rose-300">
                  {cloudSyncError}
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpenSettings('data');
                onCloseMobile();
              }}
              className="w-full min-h-[44px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/6 dark:hover:bg-white/6 transition-colors"
            >
              <CloudOff className="w-4 h-4 shrink-0 text-[#5F6368] dark:text-[#9AA0A6]" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium truncate">{t('sidebar.localMode')}</div>
                <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                  {t('sidebar.syncLocal')}
                </div>
              </div>
            </button>
          )}
          </div>

          {(!simpleMode || hebammeActiveSpot === 'main-sb-status') && (
            <button data-hebamme-spot="main-sb-status"
              type="button"
              onClick={() => {
                onOpenSettings('engines');
                onCloseMobile();
              }}
              className="w-full min-h-[44px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/6 dark:hover:bg-white/6 transition-colors"
            >
              {activeProfile.provider === 'none' ? (
                <>
                  <Ban className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate text-rose-600 dark:text-rose-400">
                      {t('common.noAi')}
                    </div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                      {t('common.pureChat')}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <Cpu className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{displayProfileName}</div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate font-mono">
                      {activeProfile.selectedModel}
                    </div>
                  </div>
                </>
              )}
            </button>
          )}

          <button data-hebamme-spot="main-sb-settings"
            type="button"
            onClick={() => {
              onOpenSettings('behavior');
              onCloseMobile();
            }}
            className="w-full min-h-[44px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/6 transition-colors"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>{t('sidebar.settings')}</span>
          </button>

          <div className="px-3 pt-1 pb-0.5 text-[10px] font-mono tracking-tight text-[#5F6368]/85 dark:text-[#9AA0A6]/80 select-none">
            {APP_FULL_VERSION}
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (stufenlos ziehbar 240–540 px, Doppelklick = Standard 280 px) */}
      <aside
        style={{ width: isDesktopCollapsed ? 0 : sidebarWidth }}
        onScrollCapture={clearHoverTooltip}
        className={`relative hidden lg:block shrink-0 overflow-hidden ${
          isResizingSidebar ? '' : 'transition-[width] duration-200 ease-out'
        }`}
      >
        <div style={{ width: sidebarWidth }} className="h-full">{sidebarContent}</div>
        {!isDesktopCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="Ziehen zum Vergrößern/Verkleinern (Doppelklick: Standardbreite)"
            onDoubleClick={() => {
              setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
              try { window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(DEFAULT_SIDEBAR_WIDTH)); } catch {}
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.preventDefault();
              clearHoverTooltip();
              setIsResizingSidebar(true);
              const startX = e.clientX;
              const startW = sidebarWidth;
              let latestW = startW;
              document.body.style.cursor = 'col-resize';
              document.body.style.userSelect = 'none';
              const onMove = (ev: PointerEvent) => {
                latestW = Math.max(
                  MIN_SIDEBAR_WIDTH,
                  Math.min(MAX_SIDEBAR_WIDTH, Math.round(startW + (ev.clientX - startX)))
                );
                setSidebarWidth(latestW);
              };
              const onUp = () => {
                setIsResizingSidebar(false);
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                try { window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(latestW)); } catch {}
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
              window.addEventListener('pointercancel', onUp);
            }}
            className={`absolute top-0 right-0 z-30 h-full w-3 touch-none cursor-col-resize transition-colors ${
              isResizingSidebar
                ? 'bg-[var(--lumina-accent)]/60'
                : 'hover:bg-[var(--lumina-accent)]/35 active:bg-[var(--lumina-accent)]/55'
            }`}
          />
        )}
      </aside>

      {hoverTooltip && !contextMenu && (
        <div
          role="tooltip"
          style={{ top: hoverTooltip.top, left: hoverTooltip.left, backgroundColor: "var(--mx-tooltip-bg)", color: "var(--mx-tooltip-fg)", borderColor: "var(--mx-tooltip-border)", borderRadius: "var(--mx-tooltip-radius, 12px)", boxShadow: "var(--mx-tooltip-shadow)" }}
          className="fixed z-[9990] pointer-events-none max-w-[340px] border px-3 py-1.5 backdrop-blur-md"
        >
          <div className="text-xs font-medium leading-snug break-words">{hoverTooltip.text}</div>
          {hoverTooltip.subtext && (
            <div className="mt-0.5 text-[10.5px] opacity-75 leading-tight">
              {hoverTooltip.subtext}
            </div>
          )}
        </div>
      )}

      {/* Mobile Drawer Overlay (Android & Touch Viewports) */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            style={{ width: `min(92vw, ${Math.max(310, sidebarWidth)}px)` }}
            className="relative z-10 h-full shadow-2xl"
          >
            {sidebarContent}
            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={(e) => {
                e.preventDefault();
                const startX = e.clientX;
                const startW = Math.max(310, sidebarWidth);
                let latestW = startW;
                const onMove = (ev: PointerEvent) => {
                  latestW = Math.max(280, Math.min(520, Math.round(startW + (ev.clientX - startX))));
                  setSidebarWidth(latestW);
                };
                const onUp = () => {
                  try { window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(latestW)); } catch {}
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                  window.removeEventListener('pointercancel', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onUp);
              }}
              className="absolute top-0 right-0 z-30 h-full w-3.5 touch-none cursor-col-resize active:bg-[var(--lumina-accent)]/45"
            />
          </aside>
        </div>
      )}

      <ContextMenu
        menu={contextMenu?.state ?? null}
        onClose={() => setContextMenu(null)}
      />

      {/* Folder Picker Modal for assigning/moving a chat */}
      {folderPickerConv && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setFolderPickerConv(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="folder-picker-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/12 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] flex items-center justify-center shrink-0">
                  <FolderInput className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="folder-picker-title"
                    className="font-display text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
                  >
                    {t('contextMenu.folder')}
                  </h3>
                  <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] truncate">
                    {folderPickerConv.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFolderPickerConv(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#5F6368] hover:bg-black/8 dark:hover:bg-white/10"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => {
                  onSetConversationCategory(folderPickerConv.id, undefined);
                  setFolderPickerConv(null);
                }}
                className={`w-full min-h-[42px] flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
                  !folderPickerConv.category
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                    : 'hover:bg-black/5 dark:hover:bg-white/6 text-[#1F1F1F] dark:text-[#E3E3E3]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <FolderX className="w-4 h-4 shrink-0 opacity-75" />
                  <span>{t('sidebar.noFolderOption')}</span>
                </span>
                {!folderPickerConv.category && <Check className="w-4 h-4 shrink-0" />}
              </button>

              {allCategories.map((cat) => {
                const isSelected =
                  folderPickerConv.category?.toLowerCase() === cat.toLowerCase();
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      onSetConversationCategory(folderPickerConv.id, cat);
                      setCollapsedCategories((prev) => {
                        const next = new Set(prev);
                        next.delete(cat);
                        return next;
                      });
                      setFolderPickerConv(null);
                    }}
                    className={`w-full min-h-[42px] flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
                      isSelected
                        ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                        : 'hover:bg-black/5 dark:hover:bg-white/6 text-[#1F1F1F] dark:text-[#E3E3E3]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Folder className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
                      <span className="truncate">{cat}</span>
                    </span>
                    {isSelected && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-black/8 dark:border-white/8 space-y-2">
              <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                {t('sidebar.createAndAssignFolder')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={folderPickerNewName}
                  onChange={(e) => setFolderPickerNewName(e.target.value.slice(0, 48))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && folderPickerNewName.trim()) {
                      const targetCat = folderPickerNewName.trim().slice(0, 48);
                      onSetConversationCategory(folderPickerConv.id, targetCat);
                      setCollapsedCategories((prev) => {
                        const next = new Set(prev);
                        next.delete(targetCat);
                        return next;
                      });
                      setFolderPickerConv(null);
                    }
                  }}
                  placeholder={t('sidebar.folderExamplesPlaceholder')}
                  maxLength={48}
                  className="flex-1 min-w-0 min-h-[40px] rounded-xl bg-[var(--lumina-surface)] border border-black/10 dark:border-white/10 px-3 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                />
                <button
                  type="button"
                  disabled={!folderPickerNewName.trim()}
                  onClick={() => {
                    const targetCat = folderPickerNewName.trim().slice(0, 48);
                    if (!targetCat) return;
                    onSetConversationCategory(folderPickerConv.id, targetCat);
                    setCollapsedCategories((prev) => {
                      const next = new Set(prev);
                      next.delete(targetCat);
                      return next;
                    });
                    setFolderPickerConv(null);
                  }}
                  className="min-h-[40px] rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 text-xs font-semibold hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none transition-opacity"
                >
                  {t('sidebar.assignBtn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Conversation Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(pendingDeleteConv)}
        title={t('sidebar.deleteTitle')}
        description={
          pendingDeleteConv ? (
            <>
              <p className="font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                {t('sidebar.deleteConfirmQuestion', { title: pendingDeleteConv.title })}
              </p>
              <p>
                {cloudUser ? t('sidebar.deleteCloudNote') : t('sidebar.deleteLocalNote')}
              </p>
            </>
          ) : null
        }
        confirmLabel={t('contextMenu.delete')}
        onConfirm={() => {
          if (pendingDeleteConv) {
            onDeleteConversation(pendingDeleteConv.id);
          }
          setPendingDeleteConv(null);
        }}
        onCancel={() => setPendingDeleteConv(null)}
      />

      {/* Delete Folder Confirmation (chats are preserved) */}
      <ConfirmDialog
        isOpen={Boolean(pendingDeleteCategory)}
        title={t('sidebar.deleteFolderTitle')}
        description={
          pendingDeleteCategory ? (
            <>
              <p className="font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                {t('sidebar.deleteFolderQuestion', { folder: pendingDeleteCategory.name })}
              </p>
              <p>
                {t('sidebar.deleteFolderKeepNote', { count: pendingDeleteCategory.chatCount })}
              </p>
            </>
          ) : null
        }
        confirmLabel={t('sidebar.deleteFolderMenu')}
        onConfirm={() => {
          if (pendingDeleteCategory) {
            onDeleteCategory(pendingDeleteCategory.name);
          }
          setPendingDeleteCategory(null);
        }}
        onCancel={() => setPendingDeleteCategory(null)}
      />
    </>
  );
};
