import { copyTextReliable } from '../utils/clipboardBridge';
import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  Maximize2,
} from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
  hideThinking?: boolean;
  modelLabel?: string;
  onImageClick?: (src: string, alt?: string) => void;
}

interface ParsedContent {
  thinking: string | null;
  isThinkingOpen: boolean;
  answer: string;
}


const CollapsibleDetailsSection: React.FC<{
  title: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}> = ({ title, defaultOpen, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  React.useEffect(() => {
    setOpen(defaultOpen);
  }, [defaultOpen]);
  return (
    <div className="my-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.03] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-75" />}
        <span>{title || 'Technische Details'}</span>
      </button>
      {open && (
        <div className="px-3.5 pb-3 pt-1.5 border-t border-black/5 dark:border-white/5 text-xs text-neutral-700 dark:text-neutral-300">
          {children}
        </div>
      )}
    </div>
  );
};

function splitCollapsibleSections(text: string): Array<{ kind: 'md'; content: string } | { kind: 'details'; title: string; open: boolean; content: string }> {
  const re = /:::details(-open)?\[([^\]]*)\]\r?\n([\s\S]*?)\r?\n:::/g;
  const parts: Array<{ kind: 'md'; content: string } | { kind: 'details'; title: string; open: boolean; content: string }> = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > lastIdx) {
      const before = text.slice(lastIdx, m.index).trim();
      if (before) parts.push({ kind: 'md', content: before });
    }
    parts.push({
      kind: 'details',
      open: m[1] === '-open',
      title: m[2].trim() || 'Technische Details',
      content: m[3].trim(),
    });
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < text.length) {
    const rest = text.slice(lastIdx).trim();
    if (rest) parts.push({ kind: 'md', content: rest });
  }
  return parts.length > 0 ? parts : [{ kind: 'md', content: text }];
}

function maskInlineCode(input: string): string {
  return input.replace(/`[^`\n]*`/g, (match) => ' '.repeat(match.length));
}

function splitThinkingBlocks(raw: string): ParsedContent {
  const thinkingParts: string[] = [];
  let isThinkingOpen = false;

  // Optionales Konferenz-Rollenpräfix am Nachrichtenanfang (z. B. "[KI ...]: ") temporär abtrennen,
  // damit nachfolgende Denkblöcke zuverlässig erkannt und extrahiert werden.
  let rolePrefix = '';
  let contentBody = raw;
  const rolePrefixMatch = /^(\s*\[(?!\/?thought\b)[^\]]+\]:\s*)/i.exec(raw);
  if (rolePrefixMatch) {
    rolePrefix = rolePrefixMatch[1];
    contentBody = raw.slice(rolePrefix.length);
  }

  // Echte KI-Denkblöcke stehen ausschließlich vor dem ersten Markdown-Codeblock (```).
  // Alles ab dem ersten ``` bleibt unangetastet, damit Codebeispiele mit Think-Tags nie verschluckt werden.
  const firstFenceIdx = contentBody.indexOf('```');
  let prefix = firstFenceIdx >= 0 ? contentBody.slice(0, firstFenceIdx) : contentBody;
  const tailFromFirstCodeBlock = firstFenceIdx >= 0 ? contentBody.slice(firstFenceIdx) : '';

  const openTagRegex = /<(think|thought)>|\[thought\b[^\]]*\]/i;
  const closeTagRegex = /<\/(think|thought)>|\[\/thought\]/i;

  let safety = 0;
  while (safety < 12) {
    safety += 1;
    const searchablePrefix = maskInlineCode(prefix);
    const openMatch = openTagRegex.exec(searchablePrefix);
    const closeMatch = closeTagRegex.exec(searchablePrefix);

    // Fall A: Verwaistes schließendes Tag ganz am Nachrichtenanfang (vor einem öffnenden Tag)
    if (closeMatch && (!openMatch || closeMatch.index < openMatch.index)) {
      if (thinkingParts.length > 0) {
        break;
      }
      const beforeClose = prefix
        .slice(0, closeMatch.index)
        .replace(/^\[thought\b[^\]]*\]/i, '')
        .trim();
      if (beforeClose) {
        thinkingParts.push(beforeClose);
      }
      prefix = prefix.slice(closeMatch.index + closeMatch[0].length).trimStart();
      continue;
    }

    // Fall B: Reguläres öffnendes Tag am Nachrichtenanfang (kein sichtbarer Text davor)
    if (openMatch) {
      const textBeforeOpen = prefix.slice(0, openMatch.index).trim();
      if (textBeforeOpen.length > 0) {
        break;
      }

      const actualOpenTag = prefix.slice(openMatch.index, openMatch.index + openMatch[0].length);
      const isBracketOpen = actualOpenTag.startsWith('[');
      const afterOpenIdx = openMatch.index + openMatch[0].length;
      const restAfterOpen = prefix.slice(afterOpenIdx);
      const searchableRest = maskInlineCode(restAfterOpen);
      const nextClose = closeTagRegex.exec(searchableRest);

      if (!nextClose) {
        // Bei bloßem [thought] ohne schließendes Tag oder wenn bereits ein Codeblock folgt, nicht die Antwort verschlucken
        if (isBracketOpen || tailFromFirstCodeBlock.length > 0) {
          prefix = restAfterOpen.trimStart();
          continue;
        }
        const openThinking = restAfterOpen.trim();
        if (openThinking) {
          thinkingParts.push(openThinking);
        }
        prefix = '';
        isThinkingOpen = true;
        break;
      }

      const innerThinking = restAfterOpen.slice(0, nextClose.index).trim();
      if (innerThinking) {
        thinkingParts.push(innerThinking);
      }
      const afterCloseIdx = afterOpenIdx + nextClose.index + nextClose[0].length;
      prefix = prefix.slice(afterCloseIdx).trimStart();
      continue;
    }

    break;
  }

  let working = `${prefix}${tailFromFirstCodeBlock}`.trim();

  // Eiserne Sicherheitsregel: Wenn kein offener Stream-Tag vorliegt, darf answer NIEMALS leer werden,
  // solange contentBody sichtbaren Text enthielt.
  if (!working.trim() && contentBody.trim() && !isThinkingOpen && thinkingParts.length > 0) {
    const combined = thinkingParts.join('\n\n').trim();
    const lastParagraphBreak = combined.lastIndexOf('\n\n');
    if (lastParagraphBreak > 0 && lastParagraphBreak < combined.length - 2) {
      const recoveredAnswer = combined.slice(lastParagraphBreak + 2).trim();
      const remainingThought = combined.slice(0, lastParagraphBreak).trim();
      thinkingParts.length = 0;
      if (remainingThought) {
        thinkingParts.push(remainingThought);
      }
      working = recoveredAnswer;
    } else {
      working = combined;
      thinkingParts.length = 0;
    }
  }

  const finalAnswer = working
    ? `${rolePrefix}${working}`
    : !isThinkingOpen && thinkingParts.length === 0
      ? rolePrefix.trim()
      : '';

  return {
    thinking: thinkingParts.length > 0 ? thinkingParts.join('\n\n') : null,
    isThinkingOpen,
    answer: finalAnswer,
  };
}

const SvgPreviewBlock: React.FC<{
  code: string;
  onImageClick?: (src: string, alt?: string) => void;
}> = ({ code, onImageClick }) => {
  const { t } = useTranslation();
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  const svgDataUrl = useMemo(() => {
    const trimmed = code.trim();
    const withXmlns = trimmed.includes('xmlns=')
      ? trimmed
      : trimmed.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withXmlns)}`;
  }, [code]);

  const handleCopy = async () => {
    try {
      await copyTextReliable(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = svgDataUrl;
    a.download = `matrixel-grafik-${Date.now()}.svg`;
    a.click();
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#1E1F20]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-black/8 dark:border-white/8 text-xs text-[#444746] dark:text-[#C4C7C5]">
        <span className="font-mono">{t('md.svgGraphic')}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowCode((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors"
          >
            {showCode ? <Eye className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
            <span>{showCode ? t('md.preview') : 'Code'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors"
            title={t('md.downloadSvg')}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">SVG</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {showCode ? (
        <pre className="overflow-x-auto p-4 text-[13px] leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] font-mono">
          <code>{code}</code>
        </pre>
      ) : (
        <div className="relative p-4 flex items-center justify-center bg-white dark:bg-[#131314]">
          <img
            src={svgDataUrl}
            alt="SVG"
            onClick={() => onImageClick?.(svgDataUrl, 'SVG')}
            className="max-h-96 max-w-full rounded-xl object-contain cursor-zoom-in"
          />
          {onImageClick && (
            <button
              type="button"
              onClick={() => onImageClick(svgDataUrl, 'SVG')}
              className="absolute bottom-3 right-3 rounded-xl bg-black/55 text-white p-2 hover:bg-black/75 transition-colors"
              aria-label={t('messageList.zoomImageAria')}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const CodeBlock: React.FC<{ language?: string; code: string }> = ({ language, code }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await copyTextReliable(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#1E1F20]">
      <div className="flex items-center justify-between px-4 py-2 border-b border-black/8 dark:border-white/8 text-xs text-[#444746] dark:text-[#C4C7C5]">
        <span className="font-mono lowercase">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t('common.copied')}</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>{t('common.copy')}</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-[13px] leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const MarkdownImage: React.FC<{
  src: string;
  alt?: string;
  onImageClick?: (src: string, alt?: string) => void;
}> = ({ src, alt, onImageClick }) => {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="my-3 flex flex-col gap-1 rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#1E1F20] px-4 py-3 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
        <span className="font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
          {t('messageList.imageLoadErrorTitle')}{alt ? `: ${alt}` : ''}
        </span>
        <span>
          {t('messageList.imageLoadErrorDesc')}
        </span>
        {/^https?:\/\//i.test(src) && (
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#0B57D0] dark:text-[#A8C7FA] underline break-all"
          >
            {src}
          </a>
        )}
      </span>
    );
  }

  return (
    <span className="block my-3.5">
      <img
        src={src}
        alt={alt || t('messageList.imagePreviewAria')}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        onClick={() => onImageClick?.(src, alt)}
        className="max-h-96 max-w-full rounded-2xl border border-black/10 dark:border-white/10 object-contain bg-[#F8F9FA] dark:bg-[#1E1F20] cursor-zoom-in"
        loading="lazy"
      />
      {alt && (
        <span className="block mt-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
          {alt}
        </span>
      )}
    </span>
  );
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  isStreaming,
  hideThinking = false,
  modelLabel,
  onImageClick,
}) => {
  const { t } = useTranslation();
  const parsed = useMemo(() => splitThinkingBlocks(content), [content]);
  const [expanded, setExpanded] = useState(false);

  const onlyThinkingWithoutAnswer = !isStreaming && Boolean(parsed.thinking) && !parsed.answer.trim();
  const isCloudModel = Boolean(
    modelLabel && (modelLabel.startsWith('gemini-') || modelLabel.includes(':'))
  );
  const showThinking = parsed.isThinkingOpen || expanded || onlyThinkingWithoutAnswer;

  return (
    <div className="space-y-3">
      {!hideThinking && parsed.thinking && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#1E1F20] overflow-hidden">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Brain
                className={`w-4 h-4 text-[#1A73E8] dark:text-[#A8C7FA] ${
                  parsed.isThinkingOpen && isStreaming ? 'animate-pulse' : ''
                }`}
              />
              <span>
                {parsed.isThinkingOpen && isStreaming
                  ? t('messageList.thinkingRunning')
                  : t('messageList.thinkingDone')}
              </span>
            </span>
            {showThinking ? (
              <ChevronDown className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 shrink-0" />
            )}
          </button>
          {showThinking && (
            <div className="px-4 pb-3.5 pt-2 text-xs leading-relaxed text-[#444746] dark:text-[#9AA0A6] border-t border-black/8 dark:border-white/8 whitespace-pre-wrap font-mono max-h-72 overflow-y-auto">
              {parsed.thinking}
            </div>
          )}
        </div>
      )}

      {!hideThinking && onlyThinkingWithoutAnswer && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300">
          {isCloudModel ? t('md.cloudNoAnswerHint') : t('md.localNoAnswerHint')}
        </div>
      )}

      {parsed.answer && (
        <div className="lumina-prose text-[#1F1F1F] dark:text-[#E3E3E3]">
          {splitCollapsibleSections(parsed.answer).map((seg, segIdx) => {
            const mdComponents = {
              pre({ children }: { children?: React.ReactNode }) {
                return <>{children}</>;
              },
              img({ src, alt }: { src?: string; alt?: string }) {
                if (!src) return null;
                return <MarkdownImage src={src} alt={alt} onImageClick={onImageClick} />;
              },
              code({ className, children, ...props }: { className?: string; children?: React.ReactNode; [key: string]: unknown }) {
                const match = /language-(\w+)/.exec(className || '');
                const lang = match?.[1]?.toLowerCase();
                const rawCode = String(children).replace(/\n$/, '');
                const isBlock = Boolean(match) || rawCode.includes('\n');
                if (
                  isBlock &&
                  (lang === 'svg' || lang === 'xml') &&
                  rawCode.trim().startsWith('<svg') &&
                  rawCode.includes('</svg>')
                ) {
                  return <SvgPreviewBlock code={rawCode} onImageClick={onImageClick} />;
                }
                if (isBlock) {
                  return <CodeBlock language={match?.[1]} code={rawCode} />;
                }
                return (
                  <code
                    className="rounded-md bg-black/6 dark:bg-white/10 px-1.5 py-0.5 text-[0.875em] font-mono text-[#0B57D0] dark:text-[#A8C7FA]"
                    {...props}
                  >
                    {children}
                  </code>
                );
              },
            };
            if (seg.kind === 'details') {
              return (
                <CollapsibleDetailsSection key={segIdx} title={seg.title} defaultOpen={seg.open}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents as any}>
                    {seg.content}
                  </ReactMarkdown>
                </CollapsibleDetailsSection>
              );
            }
            return (
              <ReactMarkdown key={segIdx} remarkPlugins={[remarkGfm]} components={mdComponents as any}>
                {seg.content}
              </ReactMarkdown>
            );
          })}
        </div>
      )}
    </div>
  );
};
