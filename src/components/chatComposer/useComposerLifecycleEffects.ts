import { useEffect } from 'react';
import type React from 'react';
import { loadDraftText, saveDraftText, type SpeechRecognitionInstanceLike, type MicIssueKind } from './ChatComposerSpeechAndDraftHelper';

export interface UseComposerLifecycleEffectsParams {
  conversationId: string | null;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  lastConvIdRef: React.MutableRefObject<string | null>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  electronSpellRef: React.MutableRefObject<{ word: string; suggestions: string[]; updatedAt: number } | null>;
  silenceTimerRef: React.MutableRefObject<number | null>;
  audioMonitorCleanupRef: React.MutableRefObject<(() => void) | null>;
  mediaStreamRef: React.MutableRefObject<MediaStream | null>;
  recognitionRef: React.MutableRefObject<SpeechRecognitionInstanceLike | null>;
  mediaRecorderRef: React.MutableRefObject<MediaRecorder | null>;
  isListening: boolean;
  listeningMode: 'webspeech' | 'recorder' | null;
  setRecordingSeconds: React.Dispatch<React.SetStateAction<number>>;
  quoteInsert?: { id: number; text: string } | null;
  setFileError: React.Dispatch<React.SetStateAction<string | null>>;
  setMicIssue: React.Dispatch<React.SetStateAction<MicIssueKind | null>>;
}

export function useComposerLifecycleEffects({
  conversationId,
  input,
  setInput,
  lastConvIdRef,
  textareaRef,
  electronSpellRef,
  silenceTimerRef,
  audioMonitorCleanupRef,
  mediaStreamRef,
  recognitionRef,
  mediaRecorderRef,
  isListening,
  listeningMode,
  setRecordingSeconds,
  quoteInsert,
  setFileError,
  setMicIssue,
}: UseComposerLifecycleEffectsParams) {
  const clearVoiceSilenceGuards = () => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (audioMonitorCleanupRef.current) {
      try { audioMonitorCleanupRef.current(); } catch { /* noop */ }
      audioMonitorCleanupRef.current = null;
    }
  };

  // Listen for native Electron spellchecker suggestions if running inside desktop AppImage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSpellPayload = (payload: unknown) => {
      if (!payload || typeof payload !== 'object') return;
      const p = payload as { word?: unknown; suggestions?: unknown };
      const word = typeof p.word === 'string' ? p.word.trim() : '';
      const suggestions = Array.isArray(p.suggestions)
        ? p.suggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [];
      if (word || suggestions.length > 0) {
        electronSpellRef.current = { word, suggestions: suggestions.slice(0, 4), updatedAt: Date.now() };
      }
    };

    const onCustomEvent = (evt: Event) => {
      handleSpellPayload((evt as CustomEvent).detail);
    };
    window.addEventListener('matrixel-spellcheck', onCustomEvent);

    let cleanupIpc: (() => void) | null = null;
    try {
      const electronWin = window as unknown as {
        electronAPI?: {
          onSpellcheckSuggestions?: (cb: (data: unknown) => void) => (() => void) | void;
        };
        require?: (mod: string) => {
          ipcRenderer?: {
            on?: (channel: string, listener: (_event: unknown, data: unknown) => void) => void;
            removeListener?: (
              channel: string,
              listener: (_event: unknown, data: unknown) => void
            ) => void;
          };
        };
      };
      const unsub = electronWin.electronAPI?.onSpellcheckSuggestions?.(handleSpellPayload);
      if (typeof unsub === 'function') {
        cleanupIpc = unsub;
      } else {
        const ipc = electronWin.require?.('electron')?.ipcRenderer;
        if (ipc?.on) {
          const listener = (_event: unknown, data: unknown) => handleSpellPayload(data);
          ipc.on('matrixel-spellcheck', listener);
          cleanupIpc = () => ipc.removeListener?.('matrixel-spellcheck', listener);
        }
      }
    } catch {
      // Not inside Electron
    }

    return () => {
      window.removeEventListener('matrixel-spellcheck', onCustomEvent);
      cleanupIpc?.();
    };
  }, []);

  const stopActiveMediaStream = () => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopActiveMediaStream();
    };
  }, []);

  useEffect(() => {
    if (!isListening) {
      setRecordingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isListening]);

  useEffect(() => {
    if (lastConvIdRef.current !== conversationId) {
      lastConvIdRef.current = conversationId;
      setInput(loadDraftText(conversationId));
      return;
    }
    saveDraftText(conversationId, input);
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input, conversationId]);

  useEffect(() => {
    if (!quoteInsert || !quoteInsert.text.trim()) return;
    const w = window as unknown as { __mxConsumedQuoteIds?: Set<number> };
    if (!w.__mxConsumedQuoteIds) w.__mxConsumedQuoteIds = new Set<number>();
    if (w.__mxConsumedQuoteIds.has(quoteInsert.id)) return;
    w.__mxConsumedQuoteIds.add(quoteInsert.id);

    const rawSnippet = quoteInsert.text.trim().slice(0, 600);
    const quoted = rawSnippet
      .split('\n')
      .slice(0, 6)
      .map((line) => `> ${line}`)
      .join('\n');
    setInput((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${quoted}\n\n` : `${quoted}\n\n`));
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, [quoteInsert]);


  return {
    clearVoiceSilenceGuards,
    stopActiveMediaStream,
  };
}
