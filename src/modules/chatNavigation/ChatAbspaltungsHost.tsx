import React, { useEffect } from 'react';
import type { ChatMessage, Conversation, EngineProfile } from '../../types/chat';
import { chatAbspaltungsBus, type KiChatSplitBefehl } from './ChatAbspaltungsBus';
import { defaultChatAbspaltungsEngine } from './ChatAbspaltungsEngine';

export interface ChatAbspaltungsHostProps {
  allConversations?: Conversation[];
  activeConversation: Conversation | null;
  activeProfile: EngineProfile;
  resolveConversationMessages: (conv: Conversation) => Promise<ChatMessage[]>;
  onPersistSplitConversation: (splitConv: Conversation, options?: { switchToNew?: boolean }) => Promise<void>;
}

function findeNachrichtIndex(
  liste: ChatMessage[],
  opts: { id?: string; index1Based?: number; text?: string; sucheVonHinten?: boolean }
): number {
  if (opts.id) {
    const idx = liste.findIndex((m) => m.id === opts.id);
    if (idx !== -1) return idx;
  }
  if (opts.text && opts.text.trim()) {
    const needle = opts.text.trim().toLowerCase();
    if (opts.sucheVonHinten) {
      for (let i = liste.length - 1; i >= 0; i--) {
        if ((liste[i]?.content || '').toLowerCase().includes(needle)) return i;
      }
    } else {
      const idx = liste.findIndex((m) => (m.content || '').toLowerCase().includes(needle));
      if (idx !== -1) return idx;
    }
  }
  if (typeof opts.index1Based === 'number' && Number.isFinite(opts.index1Based)) {
    return Math.max(0, Math.min(liste.length - 1, Math.round(opts.index1Based) - 1));
  }
  return -1;
}

export const ChatAbspaltungsHost: React.FC<ChatAbspaltungsHostProps> = ({
  activeConversation,
  resolveConversationMessages,
  onPersistSplitConversation,
}) => {
  useEffect(() => {
    const ladeVollVerlauf = async (conv: Conversation): Promise<ChatMessage[]> => {
      try {
        const voll = await resolveConversationMessages(conv);
        return voll.length >= conv.messages.length ? voll : conv.messages;
      } catch {
        return conv.messages;
      }
    };

    const fuehreKiBefehlAus = async (conv: Conversation, befehl: KiChatSplitBefehl) => {
      const liste = await ladeVollVerlauf(conv);
      if (liste.length === 0) return;

      let sIdx = findeNachrichtIndex(liste, {
        id: befehl.fromMessageId,
        text: befehl.fromText,
        index1Based: befehl.fromIndex,
        sucheVonHinten: false,
      });
      if (sIdx === -1) sIdx = 0;

      const hatEndeVorgabe = Boolean(
        befehl.toMessageId || (befehl.toText && befehl.toText.trim()) || typeof befehl.toIndex === 'number'
      );
      let eIdx = hatEndeVorgabe
        ? findeNachrichtIndex(liste.slice(sIdx), {
            id: befehl.toMessageId,
            text: befehl.toText,
            index1Based:
              typeof befehl.toIndex === 'number' ? Math.max(1, befehl.toIndex - sIdx) : undefined,
            sucheVonHinten: false,
          })
        : liste.length - 1 - sIdx;
      if (eIdx === -1) eIdx = liste.length - 1 - sIdx;
      const absEndIdx = Math.min(liste.length - 1, sIdx + eIdx);

      const startMsg = liste[sIdx];
      const endMsg = liste[absEndIdx];
      if (!startMsg || !endMsg) return;

      const neuerChat = defaultChatAbspaltungsEngine.baueAbgespaltenenChat({
        quellChat: conv,
        alleNachrichten: liste,
        startMessageId: startMsg.id,
        endMessageId: endMsg.id,
        neuerTitel: befehl.title,
        uebergabeNotiz: befehl.handoffNote,
      });
      if (neuerChat) {
        await onPersistSplitConversation(neuerChat, {
          switchToNew: Boolean(befehl.switchToNew),
        });
      }
    };

    const unsub = chatAbspaltungsBus.abonnieren((aktion) => {
      if (!activeConversation) return;

      if (aktion.typ === 'direkt-ab-hier') {
        void (async () => {
          const liste = await ladeVollVerlauf(activeConversation);
          const neuerChat = defaultChatAbspaltungsEngine.baueAbgespaltenenChat({
            quellChat: activeConversation,
            alleNachrichten: liste,
            startMessageId: aktion.startMessageId,
          });
          if (neuerChat) {
            await onPersistSplitConversation(neuerChat, { switchToNew: true });
          }
        })();
        return;
      }

      if (aktion.typ === 'bis-hierher') {
        void (async () => {
          const liste = await ladeVollVerlauf(activeConversation);
          const erste = liste[0];
          if (!erste) return;
          const neuerChat = defaultChatAbspaltungsEngine.baueAbgespaltenenChat({
            quellChat: activeConversation,
            alleNachrichten: liste,
            startMessageId: erste.id,
            endMessageId: aktion.endMessageId,
          });
          if (neuerChat) {
            await onPersistSplitConversation(neuerChat, { switchToNew: true });
          }
        })();
        return;
      }

      if (aktion.typ === 'ki-abspaltung') {
        void fuehreKiBefehlAus(activeConversation, aktion.befehl);
      }
    });

    return () => {
      unsub();
    };
  }, [activeConversation, resolveConversationMessages, onPersistSplitConversation]);

  return null;
};
