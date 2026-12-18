import React, { useEffect } from 'react';
import {
  loadNotesTodoCategories,
  playGentleReminderChime,
  requestImmediateNotesTodoSync,
  saveNotesTodoCategories,
  subscribeNotesTodoChanges,
  subscribeNotesTodoSyncStatus,
  type NotesTodoCategory,
  type NotesTodoSyncStatus,
} from '../../services/notesTodoStorage';

export interface UseNotesBoardLifecycleParams {
  isOpen: boolean;
  embeddedStage?: boolean;
  activeCategoryId: string;
  editingNoteId: string | null;
  editingTodoId: string | null;
  creatingList: boolean;
  renamingListId: string | null;
  onClose: () => void;
  setNowTick: (val: number) => void;
  setSyncStatus: (val: NotesTodoSyncStatus) => void;
  setZenMode: (val: boolean) => void;
  setCategories: React.Dispatch<React.SetStateAction<NotesTodoCategory[]>>;
  setActiveCategoryId: React.Dispatch<React.SetStateAction<string>>;
}

export function useNotesBoardLifecycle({
  isOpen,
  embeddedStage,
  activeCategoryId,
  editingNoteId,
  editingTodoId,
  creatingList,
  renamingListId,
  onClose,
  setNowTick,
  setSyncStatus,
  setZenMode,
  setCategories,
  setActiveCategoryId,
}: UseNotesBoardLifecycleParams) {
  // 12-Sekunden-Wächter für fällige Erinnerungen
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      const currentCats = loadNotesTodoCategories();
      let changed = false;
      for (const cat of currentCats) {
        for (const t of cat.todos) {
          if (t.done) continue;
          const eff = t.snoozedUntil && t.snoozedUntil > (t.dueAt || 0) ? t.snoozedUntil : t.dueAt;
          if (eff && eff <= now && (!t.notifiedAt || t.notifiedAt < eff)) {
            t.notifiedAt = now;
            changed = true;
            playGentleReminderChime();
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                new Notification(`🌸 Erinnerung: ${t.text}`, {
                  body: t.description || `Liste: ${cat.icon} ${cat.name}`,
                  tag: `matrixel-todo-${t.id}`,
                });
              } catch {}
            }
          }
        }
      }
      if (changed) {
        saveNotesTodoCategories(currentCats);
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return subscribeNotesTodoSyncStatus((st) => setSyncStatus(st));
  }, []);

  const requestBrowserNotificationPermission = () => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  };

  useEffect(() => {
    const onZenMode = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean; collapsed?: boolean } | undefined>).detail;
      if (typeof detail?.active === 'boolean') {
        setZenMode(detail.active);
      } else if (typeof detail?.collapsed === 'boolean') {
        setZenMode(detail.collapsed);
      }
    };
    window.addEventListener('matrixel:whiteboard-zen-mode', onZenMode);
    return () => window.removeEventListener('matrixel:whiteboard-zen-mode', onZenMode);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const fresh = loadNotesTodoCategories();
    setCategories(fresh);
    if (!fresh.some((c) => c.id === activeCategoryId) && fresh[0]) {
      setActiveCategoryId(fresh[0].id);
    }
    requestImmediateNotesTodoSync();
  }, [isOpen]);

  useEffect(() => {
    return subscribeNotesTodoChanges((updated) => {
      setCategories(updated);
      setActiveCategoryId((prevId) =>
        updated.some((c) => c.id === prevId) ? prevId : updated[0]?.id || ''
      );
    });
  }, []);

  useEffect(() => {
    if (!isOpen || embeddedStage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingNoteId && !editingTodoId && !creatingList && !renamingListId) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, embeddedStage, editingNoteId, editingTodoId, creatingList, renamingListId, onClose]);


  return {
    requestBrowserNotificationPermission,
  };
}
