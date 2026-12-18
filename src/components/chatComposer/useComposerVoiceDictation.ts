import type { ComposerTranslateFn } from './ChatComposerTypes';
import React from 'react';
import { nativeTranscribeAudio } from '../../services/nativeCloudClient';
import {
  type SpeechRecognitionInstanceLike,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionErrorEventLike,
  type MicIssueKind,
  isEmbeddedFrame,
  isMicAllowedByFramePolicy,
  queryMicPermissionState,
} from './ChatComposerSpeechAndDraftHelper';

export interface UseComposerVoiceDictationParams {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  audioChunksRef: React.MutableRefObject<Blob[]>;
  audioMonitorCleanupRef: React.MutableRefObject<(() => void) | null>;
  forceRecorderRef: React.MutableRefObject<boolean>;
  mediaRecorderRef: React.MutableRefObject<MediaRecorder | null>;
  mediaStreamRef: React.MutableRefObject<MediaStream | null>;
  recognitionRef: React.MutableRefObject<SpeechRecognitionInstanceLike | null>;
  silenceTimerRef: React.MutableRefObject<number | null>;
  input: string;
  isListening: boolean;
  isTranscribing: boolean;
  listeningMode: 'webspeech' | 'recorder' | null;
  setIsListening: React.Dispatch<React.SetStateAction<boolean>>;
  setIsTranscribing: React.Dispatch<React.SetStateAction<boolean>>;
  setListeningMode: React.Dispatch<React.SetStateAction<'webspeech' | 'recorder' | null>>;
  setMicIssue: React.Dispatch<React.SetStateAction<MicIssueKind | null>>;
  setFileError: React.Dispatch<React.SetStateAction<string | null>>;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  clearVoiceSilenceGuards: () => void;
  stopActiveMediaStream: () => void;
  locale: string;
  t: ComposerTranslateFn;
}

export function useComposerVoiceDictation({
  textareaRef,
  audioChunksRef,
  audioMonitorCleanupRef,
  forceRecorderRef,
  mediaRecorderRef,
  mediaStreamRef,
  recognitionRef,
  silenceTimerRef,
  input,
  isListening,
  isTranscribing,
  listeningMode,
  setIsListening,
  setIsTranscribing,
  setListeningMode,
  setMicIssue,
  setFileError,
  setInput,
  clearVoiceSilenceGuards,
  stopActiveMediaStream,
  locale,
  t,
}: UseComposerVoiceDictationParams) {
  const transcribeAudioBlob = async (blob: Blob, mimeType: string) => {
    if (blob.size < 400) {
      setFileError(t('composer.errNoSpeech'));
      return;
    }
    setIsTranscribing(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.split(',')[1] || '');
        };
        reader.onerror = () => reject(new Error(t('composer.errNoSpeech')));
        reader.readAsDataURL(blob);
      });

      const { hasApiKey, isNativeApp } = await import('../../services/secureKeyStore');

      let transcript = '';
      if (isNativeApp() && (await hasApiKey('gemini'))) {
        transcript = await nativeTranscribeAudio(base64, mimeType);
      } else {
        const { getFirebaseAuthHeaders } = await import('../../firebase');
        const authHeaders = await getFirebaseAuthHeaders();
        const res = await fetch('/api/gemini/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ audioBase64: base64, mimeType }),
        });

        const data = (await res.json().catch(() => null)) as {
          text?: string;
          error?: string;
        } | null;

        if (!res.ok) {
          throw new Error(data?.error || t('composer.errNoSpeech'));
        }

        transcript = data?.text?.trim() ?? '';
      }

      if (!transcript) {
        setFileError(t('composer.errNoSpeech'));
        return;
      }

      setInput((prev) => {
        const base = prev.trimEnd();
        return base ? `${base} ${transcript}` : transcript;
      });
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    } catch (err: unknown) {
      setFileError(
        err instanceof Error
          ? err.message
          : 'Spracheingabe konnte nicht transkribiert werden.'
      );
    } finally {
      setIsTranscribing(false);
    }
  };

  const startMediaRecorderCapture = async (fromFallback = false) => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setMicIssue('insecure-context');
      setFileError(
        'Direkter Mikrofonzugriff erfordert HTTPS oder localhost. Du kannst stattdessen eine Sprachnotiz aufnehmen.'
      );
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicIssue(isEmbeddedFrame() ? 'iframe-blocked' : 'other');
      setFileError(t('composer.voiceUnsupported'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ];
      const chosenMime =
        candidates.find((c) => {
          try {
            return MediaRecorder.isTypeSupported(c);
          } catch {
            return false;
          }
        }) ?? '';

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      // Automatischer Mikrofon-Stopp: 5s Startfrist, danach 3,8s nach dem letzten Wort
      clearVoiceSilenceGuards();
      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtxCtor) {
          const audioCtx = new AudioCtxCtor();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          let lastVoiceTs = Date.now();
          let hasDetectedSpeech = false;
          const monitorInterval = window.setInterval(() => {
            if (recorder.state !== 'recording') return;
            analyser.getByteTimeDomainData(dataArray);
            let sumSq = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const norm = (dataArray[i] - 128) / 128;
              sumSq += norm * norm;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            if (rms > 0.022) {
              hasDetectedSpeech = true;
              lastVoiceTs = Date.now();
            } else {
              const maxSilenceMs = hasDetectedSpeech ? 3800 : 5000;
              if (Date.now() - lastVoiceTs >= maxSilenceMs && recorder.state === 'recording') {
                recorder.stop();
              }
            }
          }, 200);
          audioMonitorCleanupRef.current = () => {
            window.clearInterval(monitorInterval);
            try { source.disconnect(); } catch { /* noop */ }
            void audioCtx.close().catch(() => undefined);
          };
        }
      } catch {
        // Fallback falls AudioContext nicht verfügbar
      }

      recorder.onstop = () => {
        clearVoiceSilenceGuards();
        const finalMime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        audioChunksRef.current = [];
        stopActiveMediaStream();
        setIsListening(false);
        setListeningMode(null);
        void transcribeAudioBlob(blob, finalMime);
      };

      recorder.onerror = () => {
        stopActiveMediaStream();
        setIsListening(false);
        setListeningMode(null);
        setMicIssue('other');
        setFileError('Mikrofonaufnahme wurde unterbrochen.');
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setMicIssue(null);
      setFileError(null);
      setListeningMode('recorder');
      setIsListening(true);
    } catch (err: unknown) {
      stopActiveMediaStream();
      setIsListening(false);
      setListeningMode(null);
      const errName = err instanceof Error ? err.name : '';
      const permState = await queryMicPermissionState();
      const inIframe = isEmbeddedFrame();
      const policyAllowed = isMicAllowedByFramePolicy();

      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setMicIssue('not-found');
        setFileError(t('composer.errNoMic'));
      } else if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError'
      ) {
        if (inIframe && (!policyAllowed || permState !== 'denied')) {
          setMicIssue('iframe-blocked');
          setFileError(t('composer.errMicBlocked'));
        } else if (fromFallback && permState === 'prompt') {
          setMicIssue('gesture-retry');
          setFileError(t('composer.errMicBlocked'));
        } else {
          setMicIssue('permission-denied');
          setFileError(t('composer.errMicBlocked'));
        }
      } else {
        setMicIssue('other');
        setFileError(t('composer.voiceUnsupported'));
      }
    }
  };

  const toggleVoice = () => {
    if (isTranscribing) return;
    setFileError(null);
    setMicIssue(null);

    if (isListening) {
      if (listeningMode === 'recorder' && mediaRecorderRef.current) {
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } else {
        recognitionRef.current?.stop();
        setIsListening(false);
        setListeningMode(null);
      }
      return;
    }

    if (!isMicAllowedByFramePolicy()) {
      setMicIssue('iframe-blocked');
      setFileError(t('composer.errMicBlocked'));
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec || forceRecorderRef.current) {
      void startMediaRecorderCapture(false);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = locale || 'de-DE';
      recognition.interimResults = true;
      recognition.continuous = true;
      const armSpeechSilenceTimer = (timeoutMs: number) => {
        if (silenceTimerRef.current !== null) {
          window.clearTimeout(silenceTimerRef.current);
        }
        silenceTimerRef.current = window.setTimeout(() => {
          silenceTimerRef.current = null;
          try { recognition.stop(); } catch { /* noop */ }
        }, timeoutMs);
      };
      armSpeechSilenceTimer(5000);

      const baseText = input.trim();
      let receivedAnySpeech = false;

      recognition.onresult = (event) => {
        armSpeechSilenceTimer(3800);
        receivedAnySpeech = true;
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInput(baseText ? `${baseText} ${transcript}` : transcript);
      };

      recognition.onerror = (event) => {
        const code = event?.error || '';
        setIsListening(false);
        setListeningMode(null);

        if (code === 'audio-capture') {
          setMicIssue('not-found');
          setFileError(t('composer.errNoMic'));
          return;
        }

        if (code === 'not-allowed') {
          void (async () => {
            const permState = await queryMicPermissionState();
            const inIframe = isEmbeddedFrame();
            if (permState === 'denied') {
              setMicIssue(inIframe ? 'iframe-blocked' : 'permission-denied');
              setFileError(t('composer.errMicBlocked'));
              return;
            }
            // Browser blocked Web Speech API specifically (e.g. privacy fork) while mic may still work via MediaRecorder
            forceRecorderRef.current = true;
            void startMediaRecorderCapture(true);
          })();
          return;
        }

        // Linux Chromium / Brave often reject built-in Speech API with 'network' or 'service-not-allowed'
        if (
          !receivedAnySpeech &&
          (code === 'network' || code === 'service-not-allowed' || code === 'language-not-supported')
        ) {
          forceRecorderRef.current = true;
          void startMediaRecorderCapture(true);
        }
      };

      recognition.onend = () => {
        clearVoiceSilenceGuards();
        setIsListening(false);
        setListeningMode(null);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListeningMode('webspeech');
      setIsListening(true);
    } catch {
      forceRecorderRef.current = true;
      void startMediaRecorderCapture(false);
    }
  };


  return {
    transcribeAudioBlob,
    startMediaRecorderCapture,
    toggleVoice,
  };
}
