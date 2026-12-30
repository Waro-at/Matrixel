import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, Check, User } from 'lucide-react';
import { COSMOS_AVATARS, DEFAULT_USER_AVATAR, sanitizeUserName } from '../../constants/avatars';
import type { TranslationKey } from '../../i18n/translations';

interface ChatUserIdentityPopoverProps {
  anchorRect: DOMRect | null;
  initialName: string;
  initialAvatar: string;
  defaultName: string;
  defaultAvatar: string;
  hasOverride: boolean;
  t: (key: TranslationKey) => string;
  onApply: (name: string, avatar: string) => void;
  onResetToDefault: () => void;
  onClose: () => void;
}

export const ChatUserIdentityPopover: React.FC<ChatUserIdentityPopoverProps> = ({
  anchorRect,
  initialName,
  initialAvatar,
  defaultName,
  defaultAvatar,
  hasOverride,
  t,
  onApply,
  onResetToDefault,
  onClose,
}) => {
  const [draftName, setDraftName] = useState(initialName);
  const [draftAvatar, setDraftAvatar] = useState(initialAvatar || defaultAvatar || DEFAULT_USER_AVATAR);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftName(initialName);
    setDraftAvatar(initialAvatar || defaultAvatar || DEFAULT_USER_AVATAR);
  }, [initialName, initialAvatar, defaultAvatar]);

  useEffect(() => {
    if (!anchorRect) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [anchorRect, onClose]);

  if (!anchorRect || typeof document === 'undefined') return null;

  const width = Math.min(352, window.innerWidth - 16);
  const left = Math.max(8, Math.min(anchorRect.right - width, window.innerWidth - width - 8));
  const spaceBelow = window.innerHeight - anchorRect.bottom - 12;
  const top = spaceBelow >= 330 ? anchorRect.bottom + 6 : Math.max(8, anchorRect.top - 340);

  const commit = () => {
    onApply(sanitizeUserName(draftName || defaultName), draftAvatar || defaultAvatar || DEFAULT_USER_AVATAR);
    onClose();
  };

  return createPortal(
    <div
      ref={boxRef}
      style={{ position: 'fixed', top, left, width, zIndex: 9999 }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      className="mx-card rounded-2xl border border-[var(--lumina-border)] bg-[var(--lumina-surface)] p-3.5 shadow-2xl space-y-3"
    >
      <div className="flex items-center gap-3">
        <img
          src={draftAvatar}
          alt={draftName || defaultName}
          onError={(e) => { (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR; }}
          className="w-11 h-11 rounded-full object-cover border-2 border-[var(--lumina-accent)] shrink-0 bg-[#0f172a]"
        />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[var(--lumina-text)] truncate">
            Identität für dieses Gespräch
          </div>
          <div className="text-[11px] text-[var(--lumina-text-muted)] truncate">
            Synchronisiert mit Matrixel C++ & Tablet
          </div>
        </div>
      </div>

      <div className="relative flex items-center">
        <User className="w-3.5 h-3.5 absolute left-2.5 text-[var(--lumina-text-muted)] pointer-events-none" />
        <input
          type="text"
          value={draftName}
          placeholder={defaultName}
          maxLength={48}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
          className="w-full rounded-xl border border-[var(--lumina-border)] bg-[var(--lumina-bg)] pl-8 pr-3 py-1.5 text-xs text-[var(--lumina-text)] focus:outline-none focus:border-[var(--lumina-accent)]"
        />
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {COSMOS_AVATARS.map((item) => {
          const selected = draftAvatar === item.path;
          const loc = t(`avatar.${item.id}` as TranslationKey);
          const lbl = loc === `avatar.${item.id}` ? item.label : loc;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setDraftAvatar(item.path)}
              onDoubleClick={() => { onApply(sanitizeUserName(draftName || defaultName), item.path); onClose(); }}
              className={`flex flex-col items-center gap-1 rounded-xl p-1.5 border transition-all ${
                selected
                  ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]'
                  : 'border-black/10 dark:border-white/10 hover:bg-[var(--lumina-surface-hover)]'
              }`}
            >
              <img src={item.path} alt={lbl} className="w-8 h-8 rounded-full object-cover" />
              <span className="text-[10px] leading-tight truncate max-w-full text-[var(--lumina-text)]">{lbl}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        {hasOverride ? (
          <button
            type="button"
            onClick={() => { onResetToDefault(); onClose(); }}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold border border-[var(--lumina-border)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Standard</span>
          </button>
        ) : <span />}
        <button
          type="button"
          onClick={commit}
          className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold bg-[var(--lumina-accent)] text-white shadow-xs"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Übernehmen</span>
        </button>
      </div>
    </div>,
    document.body
  );
};
