import React, { useEffect, useRef, useState } from 'react';
import { Check, Sparkles, Upload, User, X } from 'lucide-react';
import {
  COSMOS_AVATARS,
  DEFAULT_USER_AVATAR,
  DEFAULT_USER_NAME,
  resizeAvatarImageToDataUrl,
  sanitizeUserName,
  type LocalUserProfile,
} from '../constants/avatars';
import { useTranslation } from '../i18n/LanguageContext';

interface ProfileModalProps {
  isOpen: boolean;
  profile: LocalUserProfile;
  onClose: () => void;
  onSave: (nextProfile: LocalUserProfile) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  profile,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const [nameInput, setNameInput] = useState(profile.userName);
  const [avatarInput, setAvatarInput] = useState(profile.userAvatar);
  const [showAvatarsInput, setShowAvatarsInput] = useState(profile.showChatAvatars !== false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNameInput(profile.userName);
    setAvatarInput(profile.userAvatar);
    setShowAvatarsInput(profile.showChatAvatars !== false);
    setUploadError(null);
  }, [isOpen, profile]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isCustomUpload = avatarInput.startsWith('data:image/');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError(t('prof.errInvalidImage'));
      return;
    }
    setUploadError(null);
    setIsProcessingUpload(true);
    try {
      const resized = await resizeAvatarImageToDataUrl(file);
      setAvatarInput(resized);
    } catch {
      setUploadError(t('prof.errProcessImage'));
    } finally {
      setIsProcessingUpload(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      userName: sanitizeUserName(nameInput),
      userAvatar: avatarInput || DEFAULT_USER_AVATAR,
      showChatAvatars: showAvatarsInput,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('profile.title')}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-2xl p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span>{t('prof.title')}</span>
            </h2>
            <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
              {t('prof.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
            aria-label={t('common.close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Live Preview + Name Input */}
          <div className="flex items-center gap-4 rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/8 p-3.5">
            <img
              src={avatarInput}
              alt={sanitizeUserName(nameInput)}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
              }}
              className="w-16 h-16 rounded-full object-cover border-2 border-amber-400/75 shadow-md shrink-0 bg-[#0f172a]"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <label
                htmlFor="matrixel-profile-name"
                className="block text-xs font-medium text-[#444746] dark:text-[#C4C7C5]"
              >
                {t('prof.nameLabel')}
              </label>
              <div className="relative flex items-center">
                <User className="w-4 h-4 absolute left-3 text-[#5F6368] dark:text-[#9AA0A6] pointer-events-none" />
                <input
                  id="matrixel-profile-name"
                  type="text"
                  value={nameInput === DEFAULT_USER_NAME ? t('profile.userFallback') : nameInput}
                  onChange={(e) => setNameInput(e.target.value.slice(0, 48))}
                  placeholder={t('profile.userFallback')}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--lumina-bg)] border border-black/12 dark:border-white/12 pl-9 pr-3 text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368]/70 dark:placeholder:text-[#9AA0A6]/70 focus:outline-none focus:border-[var(--lumina-accent)]"
                />
              </div>
            </div>
          </div>

          {/* Kosmos Avatar Gallery */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                {t('prof.galleryTitle')}
              </span>
              {isCustomUpload && (
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-300">
                  {t('prof.customPhotoActive')}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {COSMOS_AVATARS.map((item) => {
                const isSelected = avatarInput === item.path;
                const localizedLabel = t(`avatar.${item.id}`);
                const displayLabel = localizedLabel === `avatar.${item.id}` ? item.label : localizedLabel;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setAvatarInput(item.path);
                      setUploadError(null);
                    }}
                    className={`group relative flex flex-col items-center gap-1.5 rounded-2xl p-2.5 border transition-all min-h-[92px] ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/12 ring-2 ring-amber-400/50 shadow-sm'
                        : 'border-black/8 dark:border-white/8 bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)]'
                    }`}
                  >
                    <img
                      src={item.path}
                      alt={displayLabel}
                      className="w-12 h-12 rounded-full object-cover border-2 border-amber-400/60 shadow-sm group-hover:scale-105 transition-transform bg-[#0f172a]"
                    />
                    <span className="text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] text-center leading-tight line-clamp-2">
                      {displayLabel}
                    </span>
                    {isSelected && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-amber-400 text-[#1F1F1F] flex items-center justify-center shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Photo Upload */}
          <div className="space-y-2 rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/8 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {t('prof.uploadTitle')}
                </div>
                <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('prof.uploadDesc')}
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isProcessingUpload}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 bg-[var(--lumina-bg)] hover:bg-black/5 dark:hover:bg-white/6 px-3.5 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors disabled:opacity-50"
              >
                <Upload className="w-4 h-4 text-amber-500" />
                <span>{isProcessingUpload ? t('prof.uploading') : t('prof.choosePhoto')}</span>
              </button>
            </div>
            {uploadError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{uploadError}</p>
            )}
          </div>

          {/* Display Settings (Device-local) */}
          <div className="rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/8 p-3.5">
            <div className="flex items-center justify-between gap-4 min-h-[44px]">
              <div className="space-y-0.5 min-w-0">
                <label
                  htmlFor="matrixel-show-chat-avatars"
                  className="block text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] cursor-pointer"
                >
                  {t('prof.showAvatarsTitle')}
                </label>
                <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                  {t('prof.showAvatarsDesc')}
                </p>
              </div>
              <button
                id="matrixel-show-chat-avatars"
                type="button"
                role="switch"
                aria-checked={showAvatarsInput}
                onClick={() => setShowAvatarsInput((prev) => !prev)}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lumina-accent)] ${
                  showAvatarsInput
                    ? 'bg-[var(--lumina-accent)]'
                    : 'bg-black/20 dark:bg-white/20'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform ${
                    showAvatarsInput ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-5 py-2 text-sm font-semibold hover:opacity-95 transition-opacity shadow-sm"
            >
              <Check className="w-4 h-4" />
              <span>{t('prof.saveBtn')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
