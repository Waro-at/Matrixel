import type React from 'react';
import type { Attachment } from '../../types/chat';
import { saveDraftText } from './ChatComposerSpeechAndDraftHelper';

export interface UseComposerSubmitHandlersParams {
  conversationId: string | null;
  isGenerating: boolean;
  isNoAiMode: boolean;
  isGeminiDirectModel: boolean;
  isWorkbenchRunning?: boolean;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  attachments: Attachment[];
  setAttachments: React.Dispatch<React.SetStateAction<Attachment[]>>;
  imageMode: boolean;
  setImageMode: React.Dispatch<React.SetStateAction<boolean>>;
  setFileError: React.Dispatch<React.SetStateAction<string | null>>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onSend: (text: string, attachments: Attachment[], options?: { forceImage?: boolean }) => void;
  onStop: () => void;
  onSendWithVisionModel?: (text: string, attachments: Attachment[]) => void;
  onSendToWorkbench?: (text: string) => void;
}

export function useComposerSubmitHandlers({
  conversationId,
  isGenerating,
  isNoAiMode,
  isGeminiDirectModel,
  isWorkbenchRunning,
  input,
  setInput,
  attachments,
  setAttachments,
  imageMode,
  setImageMode,
  setFileError,
  textareaRef,
  onSend,
  onStop,
  onSendWithVisionModel,
  onSendToWorkbench,
}: UseComposerSubmitHandlersParams) {
  const handleSubmit = () => {
    if (isGenerating) {
      onStop();
      return;
    }
    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0) return;
    const useImageMode = imageMode && isGeminiDirectModel;
    saveDraftText(conversationId, '');
    saveDraftText(null, '');
    setInput('');
    setAttachments([]);
    setImageMode(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSend(trimmed, attachments, { forceImage: useImageMode });
  };

  const handleVisionSubmit = () => {
    if (isNoAiMode || isGenerating || !onSendWithVisionModel) return;
    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0) return;
    saveDraftText(conversationId, '');
    saveDraftText(null, '');
    setInput('');
    setAttachments([]);
    setImageMode(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendWithVisionModel(trimmed, attachments);
  };

  const handleWorkbenchSubmit = () => {
    if (isNoAiMode || isGenerating || isWorkbenchRunning || !onSendToWorkbench) return;
    const trimmed = input.trim();
    saveDraftText(conversationId, '');
    saveDraftText(null, '');
    setInput('');
    setAttachments([]);
    setImageMode(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendToWorkbench(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Desktop Enter sends; Shift+Enter adds newline. On touch devices, Enter stays natural unless meta/ctrl used.
    const isCoarsePointer =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !isCoarsePointer) {
      e.preventDefault();
      handleSubmit();
    }
  };


  const handleUnlockAndSend = () => {
    if (isGenerating || isNoAiMode) return;
    const trimmed = input.trim();
    if (trimmed || attachments.length > 0) {
      handleSubmit();
      return;
    }
    saveDraftText(conversationId, '');
    saveDraftText(null, '');
    onSend('🔓', [], { forceImage: false });
  };

  return {
    handleSubmit,
    handleUnlockAndSend,
    handleVisionSubmit,
    handleWorkbenchSubmit,
    handleKeyDown,
  };
}
