import type { ComposerTranslateFn } from './ChatComposerTypes';
import React from 'react';
import { ClipboardPaste, Copy, Loader2, Scissors, Sparkles, TextSelect } from 'lucide-react';
import type { ContextMenuState } from '../ContextMenu';
import { getContextMenuLabels } from '../../constants/contextMenuLabels';
import { getFirebaseAuthHeaders } from '../../firebase';
import {
  buildClipboardFileName,
  extractLocalFilePathsFromClipboardText,
} from './ChatComposerAttachmentHelper';
import { saveDraftText } from './ChatComposerSpeechAndDraftHelper';

export interface UseComposerContextMenuParams {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  selectionRangeRef: React.MutableRefObject<{ start: number; end: number }>;
  electronSpellRef: React.MutableRefObject<{
    word: string;
    suggestions: string[];
    updatedAt: number;
  } | null>;
  spellRequestIdRef: React.MutableRefObject<number>;
  conversationId: string | null;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  setContextMenu: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  setFileError: React.Dispatch<React.SetStateAction<string | null>>;
  handleFiles: (
    fileList: FileList | File[] | null,
    options?: { validateSupported?: boolean }
  ) => Promise<void>;
  attachLocalFilePaths: (paths: string[]) => Promise<void>;
  t: ComposerTranslateFn;
  language: string;
}

export function useComposerContextMenuAndSpellcheck({
  textareaRef,
  selectionRangeRef,
  electronSpellRef,
  spellRequestIdRef,
  conversationId,
  input,
  setInput,
  setContextMenu,
  setFileError,
  handleFiles,
  attachLocalFilePaths,
  t,
  language,
}: UseComposerContextMenuParams) {
  const insertTextAtCursor = (pastedText: string) => {
    const el = textareaRef.current;
    const currentVal = input;
    const rawStart = selectionRangeRef.current.start;
    const rawEnd = selectionRangeRef.current.end;
    const start = Math.max(0, Math.min(currentVal.length, rawStart));
    const end = Math.max(start, Math.min(currentVal.length, rawEnd));
    const nextValue = currentVal.slice(0, start) + pastedText + currentVal.slice(end);
    const nextCursor = start + pastedText.length;

    setInput(nextValue);
    window.requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const copyToClipboardSafely = async (text: string): Promise<boolean> => {
    if (!text) return false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(temp);
      return ok;
    } catch {
      return false;
    }
  };

  const handlePasteFromContextMenu = async () => {
    setFileError(null);
    const clipboard = navigator.clipboard;
    if (!clipboard) {
      setFileError(
        t('composer.ui.clipboardIsUnavailableIn')
      );
      return;
    }

    const processClipboardTextOrPaths = async (rawText: string): Promise<boolean> => {
      if (!rawText) return false;
      const detectedPaths = extractLocalFilePathsFromClipboardText(rawText);
      if (detectedPaths.length > 0) {
        await attachLocalFilePaths(detectedPaths);
        return true;
      }
      insertTextAtCursor(rawText);
      return true;
    };

    try {
      if (typeof clipboard.read === 'function') {
        const items = await clipboard.read();
        const collectedFiles: File[] = [];
        let collectedText = '';
        let collectedUriText = '';

        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const fileName = buildClipboardFileName(imageType, 'png');
            collectedFiles.push(new File([blob], fileName, { type: imageType }));
            continue;
          }
          const uriType = item.types.find(
            (t) => t === 'text/uri-list' || t.includes('gnome-copied-files')
          );
          if (!collectedUriText && uriType) {
            const uriBlob = await item.getType(uriType);
            collectedUriText = await uriBlob.text();
          }
          if (!collectedText && item.types.includes('text/plain')) {
            const textBlob = await item.getType('text/plain');
            collectedText = await textBlob.text();
          }
        }

        if (collectedFiles.length > 0) {
          await handleFiles(collectedFiles, { validateSupported: true });
          if (collectedText && extractLocalFilePathsFromClipboardText(collectedText).length === 0) {
            insertTextAtCursor(collectedText);
          }
          return;
        }

        const uriPaths = extractLocalFilePathsFromClipboardText(collectedUriText);
        if (uriPaths.length > 0) {
          await attachLocalFilePaths(uriPaths);
          return;
        }

        if (await processClipboardTextOrPaths(collectedText)) {
          return;
        }
      }

      if (typeof clipboard.readText === 'function') {
        const text = await clipboard.readText();
        if (await processClipboardTextOrPaths(text)) {
          return;
        }
      }
    } catch {
      try {
        if (typeof clipboard.readText === 'function') {
          const text = await clipboard.readText();
          if (await processClipboardTextOrPaths(text)) {
            return;
          }
        }
      } catch {
        // Ignore secondary failure
      }
      try {
        const cap = (window as unknown as { Capacitor?: { Plugins?: { MatrixelMedia?: { readText?: () => Promise<{ text?: string }> } } } }).Capacitor;
        const nativeRes = await cap?.Plugins?.MatrixelMedia?.readText?.();
        if (nativeRes?.text && (await processClipboardTextOrPaths(nativeRes.text))) {
          return;
        }
      } catch {
        // ignore native fallback error
      }
      const manualPaste = window.prompt('Text hier durch Gedrückthalten einfügen:');
      if (manualPaste && (await processClipboardTextOrPaths(manualPaste))) {
        return;
      }
    }
  };

  const getWordRangeAtSelection = (
    text: string,
    selStart: number,
    selEnd: number
  ): { start: number; end: number; word: string } | null => {
    if (!text) return null;
    if (selEnd > selStart) {
      const slice = text.slice(selStart, selEnd).trim();
      if (slice && !/\s/.test(slice)) {
        const leadSpaces = text.slice(selStart, selEnd).search(/\S/);
        const start = selStart + Math.max(0, leadSpaces);
        const end = start + slice.length;
        return { start, end, word: slice };
      }
      return null;
    }

    const isWordChar = (ch: string | undefined) => Boolean(ch && /[\p{L}\p{M}\p{N}_'-]/u.test(ch));
    let pivot = Math.max(0, Math.min(text.length, selStart));
    if (pivot > 0 && !isWordChar(text[pivot]) && isWordChar(text[pivot - 1])) {
      pivot -= 1;
    }
    if (!isWordChar(text[pivot])) return null;

    let start = pivot;
    while (start > 0 && isWordChar(text[start - 1])) {
      start -= 1;
    }
    let end = pivot + 1;
    while (end < text.length && isWordChar(text[end])) {
      end += 1;
    }
    const word = text.slice(start, end);
    return word ? { start, end, word } : null;
  };

  const readInstantElectronSuggestions = (targetWord: string): string[] => {
    if (typeof window === 'undefined' || !targetWord) return [];
    const lowerTarget = targetWord.toLowerCase();
    const out: string[] = [];
    const seen = new Set<string>([lowerTarget]);

    const collect = (raw: unknown) => {
      if (!raw) return;
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (typeof item === 'string' && item.trim()) {
            const val = item.trim();
            if (!seen.has(val.toLowerCase())) {
              seen.add(val.toLowerCase());
              out.push(val);
            }
          }
        }
        return;
      }
      if (typeof raw === 'object') {
        const obj = raw as { word?: unknown; suggestions?: unknown; timestamp?: unknown };
        const objWord = typeof obj.word === 'string' ? obj.word.trim().toLowerCase() : '';
        if (objWord && objWord !== lowerTarget) return;
        if (Array.isArray(obj.suggestions)) {
          collect(obj.suggestions);
        }
      }
    };

    const win = window as unknown as { __matrixelSpellSuggestions?: unknown };
    collect(win.__matrixelSpellSuggestions);
    if (electronSpellRef.current && Date.now() - electronSpellRef.current.updatedAt < 8000) {
      collect(electronSpellRef.current);
    }

    return out.slice(0, 4);
  };

  const fetchServerSpellSuggestions = async (word: string, lang: string): Promise<string[]> => {
    try {
      const authHeaders = await getFirebaseAuthHeaders();
      const res = await fetch('/api/spellcheck', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ word, lang }),
      });
      if (!res.ok) return [];
      const data = (await res.json().catch(() => null)) as { suggestions?: unknown } | null;
      if (!data || !Array.isArray(data.suggestions)) return [];
      const lowerWord = word.toLowerCase();
      return data.suggestions
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim())
        .filter((s) => s.toLowerCase() !== lowerWord)
        .slice(0, 4);
    } catch {
      return [];
    }
  };

  const handleComposerContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = textareaRef.current;
    const start = el ? el.selectionStart ?? input.length : input.length;
    const end = el ? el.selectionEnd ?? input.length : input.length;
    selectionRangeRef.current = { start, end };

    const currentInputSnapshot = input;
    const hasSelection = end > start;
    const selectedSlice = hasSelection ? currentInputSnapshot.slice(start, end) : '';
    const hasInput = currentInputSnapshot.length > 0;
    const wordTarget = getWordRangeAtSelection(currentInputSnapshot, start, end);
    const cm = getContextMenuLabels(language);

    const buildBaseItems = (): ContextMenuState['items'] => [
      {
        id: 'paste',
        label: cm.paste,
        hint: 'Ctrl+V',
        icon: <ClipboardPaste className="w-4 h-4" />,
        onSelect: () => {
          void handlePasteFromContextMenu();
        },
      },
      {
        id: 'copy',
        label: cm.copy,
        hint: 'Ctrl+C',
        icon: <Copy className="w-4 h-4" />,
        disabled: !hasSelection,
        onSelect: () => {
          if (selectedSlice) {
            void copyToClipboardSafely(selectedSlice);
          }
        },
      },
      {
        id: 'cut',
        label: cm.cut,
        hint: 'Ctrl+X',
        icon: <Scissors className="w-4 h-4" />,
        disabled: !hasSelection,
        onSelect: () => {
          if (!selectedSlice) return;
          void copyToClipboardSafely(selectedSlice).then((ok) => {
            if (!ok) return;
            const next = currentInputSnapshot.slice(0, start) + currentInputSnapshot.slice(end);
            setInput(next);
            saveDraftText(conversationId, next);
            window.requestAnimationFrame(() => {
              textareaRef.current?.focus();
              textareaRef.current?.setSelectionRange(start, start);
            });
          });
        },
      },
      {
        id: 'select-all',
        label: cm.selectAll,
        hint: 'Ctrl+A',
        icon: <TextSelect className="w-4 h-4" />,
        disabled: !hasInput,
        onSelect: () => {
          window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.focus();
            target.select();
          });
        },
      },
    ];

    const buildSuggestionItems = (suggestions: string[]): ContextMenuState['items'] => {
      if (!wordTarget || suggestions.length === 0) return [];
      return suggestions.slice(0, 4).map((suggestion, idx) => ({
        id: `spell-suggestion-${idx}-${suggestion}`,
        label: suggestion,
        hint: idx === 0 ? cm.fixWord : undefined,
        icon: <Sparkles className="w-4 h-4 text-[var(--lumina-accent-text)]" />,
        dividerBefore: idx === 0,
        onSelect: () => {
          const nextValue =
            currentInputSnapshot.slice(0, wordTarget.start) +
            suggestion +
            currentInputSnapshot.slice(wordTarget.end);
          const nextCursor = wordTarget.start + suggestion.length;
          setInput(nextValue);
          saveDraftText(conversationId, nextValue);
          window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.focus();
            target.setSelectionRange(nextCursor, nextCursor);
          });
        },
      }));
    };

    const requestId = ++spellRequestIdRef.current;
    const instantSuggestions = wordTarget ? readInstantElectronSuggestions(wordTarget.word) : [];

    const initialItems = buildBaseItems();
    if (wordTarget) {
      if (instantSuggestions.length > 0) {
        initialItems.push(...buildSuggestionItems(instantSuggestions));
      } else if (wordTarget.word.length >= 2) {
        initialItems.push({
          id: 'spell-loading',
          label: `${cm.fixWord}…`,
          hint: wordTarget.word,
          icon: <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)]" />,
          dividerBefore: true,
          disabled: true,
          onSelect: () => {},
        });
      }
    }

    const menuPos = { x: e.clientX, y: e.clientY };
    setContextMenu({
      x: menuPos.x,
      y: menuPos.y,
      mode: 'cursor',
      items: initialItems,
    });

    if (wordTarget && wordTarget.word.length >= 2) {
      void fetchServerSpellSuggestions(wordTarget.word, language).then((serverSuggestions) => {
        if (spellRequestIdRef.current !== requestId) return;
        const merged: string[] = [];
        const seen = new Set<string>([wordTarget.word.toLowerCase()]);
        for (const candidate of [...instantSuggestions, ...serverSuggestions]) {
          const clean = candidate.trim();
          if (!clean) continue;
          const key = clean.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(clean);
          if (merged.length >= 4) break;
        }

        setContextMenu((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            items: [...buildBaseItems(), ...buildSuggestionItems(merged)],
          };
        });
      });
    }
  };


  return {
    insertTextAtCursor,
    copyToClipboardSafely,
    handlePasteFromContextMenu,
    handleComposerContextMenu,
  };
}
