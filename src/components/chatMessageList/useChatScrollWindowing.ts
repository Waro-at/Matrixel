import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../../types/chat';
import { chatSprungBus, type ChatSprungAuftrag } from '../../modules/chatNavigation/ChatSprungBus';

export interface UseChatScrollWindowingParams {
  messages: ChatMessage[];
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  onScrollToBottom?: () => void;
  hasMoreOlderMessages?: boolean;
  isCloudQuotaPaused?: boolean;
  isLoadingOlderMessages?: boolean;
  onLoadOlderMessages?: () => void;
}

export function useChatScrollWindowing({
  messages,
  scrollContainerRef,
  onScrollToBottom,
  hasMoreOlderMessages,
  isCloudQuotaPaused,
  isLoadingOlderMessages,
  onLoadOlderMessages,
}: UseChatScrollWindowingParams) {
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [showScrollToMessageTop, setShowScrollToMessageTop] = useState(false);
  const listRootRef = useRef<HTMLDivElement>(null);
  const prevFirstMsgIdRef = useRef<string | undefined>(messages[0]?.id);
  const DOM_WINDOW_STEP = 60;
  const [domVisibleCount, setDomVisibleCount] = useState<number>(DOM_WINDOW_STEP);
  const lastConvAnchorRef = useRef<string | undefined>(messages[0]?.id);
  const lastTotalLenRef = useRef<number>(messages.length);

  useEffect(() => {
    const firstId = messages[0]?.id;
    const prevTotal = lastTotalLenRef.current;
    lastTotalLenRef.current = messages.length;
    if (messages.length <= DOM_WINDOW_STEP) {
      lastConvAnchorRef.current = firstId;
      if (domVisibleCount !== DOM_WINDOW_STEP) setDomVisibleCount(DOM_WINDOW_STEP);
      return;
    }
    if (firstId !== lastConvAnchorRef.current && Math.abs(messages.length - prevTotal) > 4) {
      lastConvAnchorRef.current = firstId;
      setDomVisibleCount(DOM_WINDOW_STEP);
      return;
    }
    lastConvAnchorRef.current = firstId;
    if (messages.length > prevTotal && messages.length - prevTotal <= 4) {
      const diff = messages.length - prevTotal;
      setDomVisibleCount((prev) => Math.min(messages.length, prev + diff));
    }
  }, [messages]);

  const hiddenOlderDomCount = Math.max(0, messages.length - domVisibleCount);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [queuedJump, setQueuedJump] = useState<ChatSprungAuftrag | null>(null);

  useEffect(() => {
    const pending = chatSprungBus.holeOffenenSprung();
    if (pending) setQueuedJump(pending);
    return chatSprungBus.abonnieren((auftrag) => {
      setQueuedJump(auftrag);
    });
  }, [messages[0]?.id]);

  const activeJumpGuardUntilRef = useRef<number>(0);

  useEffect(() => {
    if (!queuedJump || messages.length === 0) return;
    let targetIdx = -1;
    if (queuedJump.messageId) {
      targetIdx = messages.findIndex((m) => m.id === queuedJump.messageId);
    }
    if (targetIdx === -1 && typeof queuedJump.messageIndex === 'number') {
      targetIdx = Math.max(0, Math.min(messages.length - 1, queuedJump.messageIndex));
    }
    if (targetIdx === -1 && queuedJump.highlightQuery) {
      const ql = queuedJump.highlightQuery.toLowerCase();
      targetIdx = messages.findIndex((m) => m.content.toLowerCase().includes(ql));
    }
    if (targetIdx === -1) {
      setQueuedJump(null);
      return;
    }
    const neededDomCount = Math.min(messages.length, messages.length - targetIdx + 8);
    if (domVisibleCount < neededDomCount) {
      activeJumpGuardUntilRef.current = Date.now() + 1800;
      setDomVisibleCount(neededDomCount);
      return;
    }
    const targetMsg = messages[targetIdx];
    // Sofort aus der Queue nehmen, damit Streaming-Updates von messages NIEMALS erneut zurückspringen!
    setQueuedJump(null);
    activeJumpGuardUntilRef.current = Date.now() + 1500;

    const alignToMessageTop = () => {
      const container =
        scrollContainerRef?.current ??
        (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
      const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(targetMsg.id) : targetMsg.id;
      const el = listRootRef.current?.querySelector('[data-mx-msg-id="' + esc + '"]') as HTMLElement | null;
      if (!el) return false;
      if (container) {
        const cRect = container.getBoundingClientRect();
        const eRect = el.getBoundingClientRect();
        const nextTop = Math.max(0, container.scrollTop + (eRect.top - cRect.top) - 16);
        container.scrollTo({ top: nextTop, behavior: 'auto' });
        prevScrollTopRef.current = container.scrollTop;
        prevScrollHeightRef.current = container.scrollHeight;
        wasNearBottomBeforeCollapseRef.current =
          container.scrollHeight - container.scrollTop - container.clientHeight < 140;
      } else {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
      return true;
    };

    const tmr1 = window.setTimeout(() => {
      if (alignToMessageTop()) {
        setHighlightedMsgId(targetMsg.id);
        window.setTimeout(() => alignToMessageTop(), 60);
        window.setTimeout(() => {
          setHighlightedMsgId((curr) => (curr === targetMsg.id ? null : curr));
        }, 2800);
      }
    }, 35);
    return () => window.clearTimeout(tmr1);
    // WICHTIG: Nicht an [messages] (Referenz bei jedem Token!) hängen, sondern nur an Länge & domVisibleCount!
  }, [queuedJump, messages.length, domVisibleCount, scrollContainerRef]);

  // Auto-DOM-Shrink: Wenn nach einem Perlen-Sprung wieder ganz unten gearbeitet wird, DOM auf 80 Nachrichten schrumpfen (0% Ruckeln!)
  useEffect(() => {
    if (queuedJump || domVisibleCount <= 80) return;
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    if (!container) return;
    const tmr = window.setTimeout(() => {
      if (Date.now() < activeJumpGuardUntilRef.current) return;
      const dist = container.scrollHeight - container.scrollTop - container.clientHeight;
      if (dist < 110 && domVisibleCount > 80) {
        setDomVisibleCount(80);
      }
    }, 900);
    return () => window.clearTimeout(tmr);
  }, [messages.length, domVisibleCount, queuedJump, scrollContainerRef]);
  const visibleMessages = React.useMemo(
    () => (hiddenOlderDomCount > 0 ? messages.slice(hiddenOlderDomCount) : messages),
    [messages, hiddenOlderDomCount]
  );

  const prevMsgCountRef = useRef<number>(visibleMessages.length);
  const prevScrollHeightRef = useRef<number>(0);
  const lastDomExpandAtRef = useRef<number>(0);
  const userScrollingFlagRef = useRef<boolean>(false);
  const prevScrollTopRef = useRef<number>(0);
  const wasNearBottomBeforeCollapseRef = useRef<boolean>(true);
  const lastObservedHeightRef = useRef<number>(0);

  useLayoutEffect(() => {
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    const currentFirstId = visibleMessages[0]?.id;
    const prevFirstId = prevFirstMsgIdRef.current;
    const prevCount = prevMsgCountRef.current;

    if (
      container &&
      prevFirstId &&
      currentFirstId &&
      currentFirstId !== prevFirstId &&
      visibleMessages.length > prevCount &&
      prevScrollHeightRef.current > 0
    ) {
      const delta = container.scrollHeight - prevScrollHeightRef.current;
      if (delta > 0) {
        container.scrollTop += delta;
      }
    }

    prevFirstMsgIdRef.current = currentFirstId;
    prevMsgCountRef.current = visibleMessages.length;
    if (container) {
      prevScrollHeightRef.current = container.scrollHeight;
      prevScrollTopRef.current = container.scrollTop;
    }
  }, [visibleMessages, scrollContainerRef]);

  useEffect(() => {
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    if (!container) {
      setShowScrollToBottom(false);
      setShowScrollToMessageTop(false);
      return;
    }

    if (lastObservedHeightRef.current === 0 && container.clientHeight > 0) {
      lastObservedHeightRef.current = container.clientHeight;
    }

    const updateVisibility = () => {
      const currentHeight = container.clientHeight;
      const prevHeight = lastObservedHeightRef.current;

      // Wenn das Chat-Rollo versenkt war (< 80px) und wieder aufgezogen wird (>= 80px)
      if (prevHeight < 80 && currentHeight >= 80) {
        lastObservedHeightRef.current = currentHeight;
        if (wasNearBottomBeforeCollapseRef.current) {
          container.scrollTop = container.scrollHeight;
          window.requestAnimationFrame(() => {
            container.scrollTop = container.scrollHeight;
            prevScrollTopRef.current = container.scrollTop;
            prevScrollHeightRef.current = container.scrollHeight;
          });
        }
        return;
      }

      // Während das Rollo weiter hochgezogen wird und der Nutzer zuvor unten war, unten halten
      if (
        prevHeight >= 80 &&
        currentHeight > prevHeight &&
        wasNearBottomBeforeCollapseRef.current
      ) {
        container.scrollTop = container.scrollHeight;
      }

      lastObservedHeightRef.current = currentHeight;

      // Im minimierten Rollo-Zustand (< 120px) den Scroll-Status nicht fälschlich überschreiben
      if (currentHeight < 120) {
        return;
      }

      const distanceToBottom =
        container.scrollHeight - container.scrollTop - currentHeight;
      wasNearBottomBeforeCollapseRef.current = distanceToBottom < 140;
      if (
        distanceToBottom < 90 &&
        domVisibleCount > 96 &&
        Date.now() > activeJumpGuardUntilRef.current
      ) {
        setDomVisibleCount(80);
      }
      setShowScrollToBottom((prev) => (prev ? distanceToBottom > 120 : distanceToBottom > 200));
      setShowScrollToMessageTop(container.scrollTop > 80);

      const scrolledUp = container.scrollTop < prevScrollTopRef.current;
      prevScrollTopRef.current = container.scrollTop;
      prevScrollHeightRef.current = container.scrollHeight;

      const nowMs = Date.now();
      if (
        userScrollingFlagRef.current &&
        scrolledUp &&
        nowMs - lastDomExpandAtRef.current > 450 &&
        container.scrollTop <= 120 &&
        container.scrollHeight > container.clientHeight + 160 &&
        hiddenOlderDomCount > 0
      ) {
        lastDomExpandAtRef.current = nowMs;
        setDomVisibleCount((prev) => Math.min(messages.length, prev + DOM_WINDOW_STEP));
        return;
      }

      if (
        scrolledUp &&
        container.scrollTop <= 24 &&
        container.scrollHeight > container.clientHeight + 120 &&
        hiddenOlderDomCount === 0 &&
        hasMoreOlderMessages &&
        !isLoadingOlderMessages &&
        !isCloudQuotaPaused &&
        onLoadOlderMessages
      ) {
        onLoadOlderMessages();
      }
    };

    updateVisibility();
    const handleUserScroll = () => {
      userScrollingFlagRef.current = true;
      updateVisibility();
      userScrollingFlagRef.current = false;
    };
    container.addEventListener('scroll', handleUserScroll, { passive: true });
    window.addEventListener('resize', updateVisibility, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateVisibility);
      ro.observe(container);
      if (listRootRef.current) ro.observe(listRootRef.current);
    }

    return () => {
      container.removeEventListener('scroll', handleUserScroll);
      window.removeEventListener('resize', updateVisibility);
      ro?.disconnect();
    };
  }, [
    scrollContainerRef,
    messages.length,
    hiddenOlderDomCount,
    hasMoreOlderMessages,
    isLoadingOlderMessages,
    isCloudQuotaPaused,
    onLoadOlderMessages,
  ]);

  const handleScrollToMessageTopClick = () => {
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    if (!container || !listRootRef.current) return;
    const viewTop = container.getBoundingClientRect().top;
    const items = (Array.from(listRootRef.current.children) as HTMLElement[]).filter(
      (el) => el.offsetHeight > 0
    );
    if (items.length === 0) {
      container.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // Finde die Nachricht, deren Anfang oberhalb des sichtbaren Fensterrands liegt:
    // Steckt man mitten in einer langen Nachricht -> springt an ihren Anfang!
    // Steht man bereits am Anfang einer Nachricht -> springt zum Anfang der Nachricht darüber!
    let targetEl: HTMLElement | null = null;
    for (let i = items.length - 1; i >= 0; i--) {
      const relTop = items[i].getBoundingClientRect().top - viewTop;
      if (relTop < -28) {
        targetEl = items[i];
        break;
      }
    }
    if (targetEl) {
      const delta = targetEl.getBoundingClientRect().top - viewTop - 16;
      container.scrollBy({ top: delta, behavior: 'smooth' });
    } else {
      container.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleScrollToBottomClick = () => {
    wasNearBottomBeforeCollapseRef.current = true;
    if (onScrollToBottom) {
      onScrollToBottom();
      return;
    }
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  };


  return {
    listRootRef,
    DOM_WINDOW_STEP,
    domVisibleCount,
    setDomVisibleCount,
    hiddenOlderDomCount,
    highlightedMsgId,
    visibleMessages,
    showScrollToBottom,
    showScrollToMessageTop,
    handleScrollToMessageTopClick,
    handleScrollToBottomClick,
  };
}
