import { jsPDF } from 'jspdf';
import type { Attachment, ChatMessage } from '../types/chat';
import { saveAttachmentBlobOnAndroidNative } from '../utils/exportFile';

function normalizePdfText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u201E\u201C\u201D\u00AB\u00BB]/g, '"')
    .replace(/[\u201A\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u25AA\u25AB\u25CF]/g, '-')
    .replace(/\u20AC/g, 'EUR')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2194/g, '<->')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u2248/g, '~')
    .replace(/[\u2713\u2714]/g, '[OK]')
    .replace(/[\u2717\u2715\u2716]/g, '[X]')
    .replace(/[^\x09\x0A\x20-\xFF]/g, '');
}

function stripThinkBlocks(content: string): string {
  return content
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim();
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt: string) => (alt ? `[Bild: ${alt}]` : '[Bild]'))
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
    .replace(/(^|[^_])_([^_\n]+)_(?!_)/g, '$1$2')
    .replace(/~~([^~]+)~~/g, '$1');
}

function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatShortTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function sanitizeFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return cleaned || 'Matrixel_Chat';
}

async function preparePdfImage(
  att: Attachment
): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG'; width: number; height: number } | null> {
  const src =
    att.previewUrl ||
    (att.mimeType.startsWith('image/') && att.dataBase64
      ? `data:${att.mimeType};base64,${att.dataBase64}`
      : '');
  if (!src || !src.startsWith('data:image/')) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        resolve(null);
        return;
      }
      if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) {
        resolve({ dataUrl: src, format: 'JPEG', width: w, height: h });
        return;
      }
      if (src.startsWith('data:image/png')) {
        resolve({ dataUrl: src, format: 'PNG', width: w, height: h });
        return;
      }
      // Convert WebP/other image formats to JPEG via canvas for universal jsPDF compatibility
      try {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
        resolve({ dataUrl: jpegUrl, format: 'JPEG', width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function exportConversationToPdf(params: {
  title: string;
  messages: ChatMessage[];
}): Promise<void> {
  const { title, messages } = params;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const marginTop = 18;
  const marginBottom = 18;
  const contentWidth = pageWidth - marginX * 2;
  const maxY = pageHeight - marginBottom;

  let y = marginTop;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > maxY) {
      doc.addPage();
      y = marginTop;
    }
  };

  const drawWrappedText = (paramsText: {
    text: string;
    x: number;
    width: number;
    font?: 'helvetica' | 'courier';
    style?: 'normal' | 'bold' | 'italic';
    size: number;
    lineHeight: number;
    color: [number, number, number];
  }) => {
    const clean = normalizePdfText(paramsText.text);
    if (!clean) {
      y += paramsText.lineHeight * 0.6;
      return;
    }
    doc.setFont(paramsText.font ?? 'helvetica', paramsText.style ?? 'normal');
    doc.setFontSize(paramsText.size);
    doc.setTextColor(paramsText.color[0], paramsText.color[1], paramsText.color[2]);

    const lines = doc.splitTextToSize(clean, paramsText.width) as string[];
    for (const line of lines) {
      ensureSpace(paramsText.lineHeight);
      doc.text(line, paramsText.x, y);
      y += paramsText.lineHeight;
    }
  };

  // Document Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 87, 208);
  doc.text('MATRIXEL · CHAT-DOKUMENT', marginX, y);
  y += 5.5;

  drawWrappedText({
    text: title || 'Unterhaltung',
    x: marginX,
    width: contentWidth,
    style: 'bold',
    size: 16,
    lineHeight: 6.8,
    color: [31, 31, 31],
  });

  const printableMessages = messages.filter((m) => !m.isError);
  const realMessageCount = printableMessages.filter((m) => m.type !== 'system_notice').length;

  y += 0.5;
  drawWrappedText({
    text: `Exportiert am ${formatDateTime(Date.now())} · ${realMessageCount} ${
      realMessageCount === 1 ? 'Nachricht' : 'Nachrichten'
    }`,
    x: marginX,
    width: contentWidth,
    size: 9,
    lineHeight: 4.5,
    color: [95, 99, 104],
  });

  y += 2;
  doc.setDrawColor(26, 115, 232);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  if (printableMessages.length === 0) {
    drawWrappedText({
      text: 'Dieser Chat enthält noch keine exportierbaren Nachrichten.',
      x: marginX,
      width: contentWidth,
      style: 'italic',
      size: 10,
      lineHeight: 5,
      color: [95, 99, 104],
    });
  }

  for (let msgIdx = 0; msgIdx < printableMessages.length; msgIdx++) {
    const msg = printableMessages[msgIdx];

    if (msg.type === 'system_notice') {
      ensureSpace(10);
      y += 1.5;
      const noticeText = normalizePdfText(
        `${formatShortTime(msg.createdAt)} · ${msg.content}`
      );
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(95, 99, 104);
      const textWidth = Math.min(contentWidth - 16, doc.getTextWidth(noticeText));
      const sideLineW = Math.max(8, (contentWidth - textWidth - 8) / 2);
      doc.setDrawColor(210, 214, 220);
      doc.setLineWidth(0.25);
      doc.line(marginX, y - 1.2, marginX + sideLineW, y - 1.2);
      doc.line(pageWidth - marginX - sideLineW, y - 1.2, pageWidth - marginX, y - 1.2);
      doc.text(noticeText, pageWidth / 2, y, { align: 'center' });
      y += 6.5;
      continue;
    }

    const isUser = msg.role === 'user';
    const speakerLabel = isUser ? 'Du' : msg.modelLabel ? `Matrixel (${msg.modelLabel})` : 'Matrixel';
    const timeLabel = formatShortTime(msg.createdAt);

    ensureSpace(14);
    if (msgIdx > 0) {
      y += 2.5;
    }

    // Speaker header strip
    doc.setFillColor(isUser ? 241 : 236, isUser ? 243 : 243, isUser ? 245 : 254);
    doc.roundedRect(marginX, y - 4, contentWidth, 6.8, 1.5, 1.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    if (isUser) {
      doc.setTextColor(55, 65, 81);
    } else {
      doc.setTextColor(11, 87, 208);
    }
    doc.text(normalizePdfText(speakerLabel), marginX + 2.5, y + 0.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(95, 99, 104);
    doc.text(normalizePdfText(timeLabel), pageWidth - marginX - 2.5, y + 0.5, {
      align: 'right',
    });

    y += 7;

    // Render message markdown body
    const cleanBody = stripThinkBlocks(msg.content || '');
    if (cleanBody) {
      const rawLines = cleanBody.replace(/\r\n/g, '\n').split('\n');
      let i = 0;

      while (i < rawLines.length) {
        const rawLine = rawLines[i];
        const trimmed = rawLine.trim();

        // Fenced code block
        if (trimmed.startsWith('```')) {
          const lang = trimmed.slice(3).trim();
          const codeLines: string[] = [];
          i++;
          while (i < rawLines.length && !rawLines[i].trim().startsWith('```')) {
            codeLines.push(rawLines[i]);
            i++;
          }
          if (i < rawLines.length && rawLines[i].trim().startsWith('```')) {
            i++;
          }

          y += 1;
          if (lang) {
            ensureSpace(5);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(95, 99, 104);
            doc.text(normalizePdfText(lang.toUpperCase()), marginX + 2, y);
            y += 3.8;
          }

          doc.setFont('courier', 'normal');
          doc.setFontSize(8.5);
          const codeInnerWidth = contentWidth - 6;
          const codeLineH = 4.1;
          const wrappedCodeLines: string[] = [];
          for (const cl of codeLines) {
            const norm = normalizePdfText(cl.replace(/\t/g, '  '));
            if (norm === '') {
              wrappedCodeLines.push('');
            } else {
              const split = doc.splitTextToSize(norm, codeInnerWidth) as string[];
              wrappedCodeLines.push(...split);
            }
          }
          if (wrappedCodeLines.length === 0) {
            wrappedCodeLines.push(' ');
          }

          let cIdx = 0;
          while (cIdx < wrappedCodeLines.length) {
            const availLines = Math.max(1, Math.floor((maxY - y - 3) / codeLineH));
            if (availLines < 2 && y > marginTop + 10) {
              doc.addPage();
              y = marginTop;
              continue;
            }
            const chunk = wrappedCodeLines.slice(cIdx, cIdx + availLines);
            const boxH = chunk.length * codeLineH + 4;
            doc.setFillColor(244, 246, 248);
            doc.setDrawColor(218, 223, 230);
            doc.setLineWidth(0.25);
            doc.roundedRect(marginX, y - 2.5, contentWidth, boxH, 1.5, 1.5, 'FD');

            doc.setFont('courier', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(31, 35, 40);
            let cy = y + 1;
            for (const line of chunk) {
              doc.text(line, marginX + 3, cy);
              cy += codeLineH;
            }
            y += boxH + 1.5;
            cIdx += chunk.length;
            if (cIdx < wrappedCodeLines.length) {
              doc.addPage();
              y = marginTop;
            }
          }
          continue;
        }

        // Empty line -> paragraph break
        if (!trimmed) {
          y += 2.2;
          i++;
          continue;
        }

        // Horizontal rule
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
          ensureSpace(4);
          y += 1.5;
          doc.setDrawColor(210, 214, 220);
          doc.setLineWidth(0.3);
          doc.line(marginX, y, pageWidth - marginX, y);
          y += 3.5;
          i++;
          continue;
        }

        // Headings (#, ##, ###, ####)
        const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
        if (headingMatch) {
          const level = headingMatch[1].length;
          const headingText = stripInlineMarkdown(headingMatch[2]);
          y += level === 1 ? 2.5 : 1.8;
          const size = level === 1 ? 13 : level === 2 ? 11.5 : 10.5;
          const lh = level === 1 ? 5.8 : level === 2 ? 5.2 : 4.8;
          drawWrappedText({
            text: headingText,
            x: marginX,
            width: contentWidth,
            style: 'bold',
            size,
            lineHeight: lh,
            color: [24, 24, 27],
          });
          y += 1;
          i++;
          continue;
        }

        // Markdown table block
        if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
          const tableRows: string[][] = [];
          while (i < rawLines.length) {
            const tLine = rawLines[i].trim();
            if (!tLine.startsWith('|')) break;
            if (/^\|[\s:|-]+\|$/.test(tLine)) {
              i++;
              continue;
            }
            const cells = tLine
              .slice(1, tLine.endsWith('|') ? -1 : undefined)
              .split('|')
              .map((c) => normalizePdfText(stripInlineMarkdown(c.trim())));
            tableRows.push(cells);
            i++;
          }

          if (tableRows.length > 0) {
            const colCount = Math.max(...tableRows.map((r) => r.length), 1);
            const colWidth = contentWidth / colCount;
            y += 1;
            for (let rIdx = 0; rIdx < tableRows.length; rIdx++) {
              const row = tableRows[rIdx];
              const isHeader = rIdx === 0;
              doc.setFont('helvetica', isHeader ? 'bold' : 'normal');
              doc.setFontSize(8.8);
              const cellWrapped = Array.from({ length: colCount }, (_, cIdx) => {
                const val = row[cIdx] || '';
                return (doc.splitTextToSize(val, colWidth - 4) as string[]) || [''];
              });
              const maxLines = Math.max(1, ...cellWrapped.map((l) => l.length));
              const rowH = maxLines * 4.2 + 3;
              ensureSpace(rowH + 1);

              if (isHeader) {
                doc.setFillColor(238, 242, 248);
                doc.rect(marginX, y - 3, contentWidth, rowH, 'F');
              }
              doc.setDrawColor(215, 220, 228);
              doc.setLineWidth(0.2);
              doc.rect(marginX, y - 3, contentWidth, rowH);

              doc.setTextColor(31, 31, 31);
              for (let cIdx = 0; cIdx < colCount; cIdx++) {
                const lines = cellWrapped[cIdx];
                for (let lIdx = 0; lIdx < lines.length; lIdx++) {
                  doc.text(lines[lIdx], marginX + cIdx * colWidth + 2, y + 0.8 + lIdx * 4.2);
                }
              }
              y += rowH;
            }
            y += 2.5;
          }
          continue;
        }

        // Blockquote
        if (trimmed.startsWith('>')) {
          const quoteText = stripInlineMarkdown(trimmed.replace(/^>+\s?/, ''));
          const qLines = doc.splitTextToSize(normalizePdfText(quoteText), contentWidth - 7) as string[];
          const blockH = Math.max(1, qLines.length) * 4.6;
          ensureSpace(blockH + 1);
          doc.setDrawColor(130, 140, 155);
          doc.setLineWidth(0.8);
          doc.line(marginX + 1.5, y - 3, marginX + 1.5, y - 3 + blockH);
          drawWrappedText({
            text: quoteText,
            x: marginX + 5,
            width: contentWidth - 7,
            style: 'italic',
            size: 9.8,
            lineHeight: 4.6,
            color: [75, 85, 99],
          });
          i++;
          continue;
        }

        // Bullet or numbered list
        const bulletMatch = /^(\s*)([-*+])\s+(.+)$/.exec(rawLine);
        const numberedMatch = /^(\s*)(\d+[.)])\s+(.+)$/.exec(rawLine);
        if (bulletMatch || numberedMatch) {
          const indentSpaces = (bulletMatch?.[1] ?? numberedMatch?.[1] ?? '').length;
          const level = Math.min(3, Math.floor(indentSpaces / 2));
          const marker = bulletMatch ? '-' : (numberedMatch?.[2] ?? '1.');
          const itemText = stripInlineMarkdown(
            bulletMatch?.[3] ?? numberedMatch?.[3] ?? trimmed
          );
          const itemX = marginX + level * 5;
          const textX = itemX + (bulletMatch ? 4.5 : 6.5);
          const itemWidth = contentWidth - (textX - marginX);

          const cleanItem = normalizePdfText(itemText);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(10);
          const wrapped = doc.splitTextToSize(cleanItem, itemWidth) as string[];
          const firstLineH = 4.7;
          ensureSpace(firstLineH);

          doc.setFont('helvetica', 'bold');
          doc.setTextColor(55, 65, 81);
          doc.text(marker, itemX, y);

          doc.setFont('helvetica', 'normal');
          doc.setTextColor(31, 31, 31);
          for (const line of wrapped) {
            ensureSpace(firstLineH);
            doc.text(line, textX, y);
            y += firstLineH;
          }
          i++;
          continue;
        }

        // Regular paragraph line (support bold prefix "**Label:** rest" cleanly)
        const boldPrefixMatch = /^\*\*([^*]+)\*\*[:\s]*(.*)$/.exec(trimmed);
        if (boldPrefixMatch && !trimmed.slice(boldPrefixMatch[1].length + 4).includes('**')) {
          const boldPart = normalizePdfText(boldPrefixMatch[1]);
          const restPart = normalizePdfText(stripInlineMarkdown(boldPrefixMatch[2] || ''));
          if (!restPart) {
            drawWrappedText({
              text: boldPart,
              x: marginX,
              width: contentWidth,
              style: 'bold',
              size: 10,
              lineHeight: 4.8,
              color: [31, 31, 31],
            });
          } else {
            drawWrappedText({
              text: `${boldPart}: ${restPart}`,
              x: marginX,
              width: contentWidth,
              size: 10,
              lineHeight: 4.8,
              color: [31, 31, 31],
            });
          }
          i++;
          continue;
        }

        drawWrappedText({
          text: stripInlineMarkdown(rawLine),
          x: marginX,
          width: contentWidth,
          size: 10,
          lineHeight: 4.8,
          color: [31, 31, 31],
        });
        i++;
      }
    }

    // Attachments (embed images or list file names)
    if (msg.attachments && msg.attachments.length > 0) {
      y += 1.5;
      for (const att of msg.attachments) {
        if (att.mimeType.startsWith('image/')) {
          const prepared = await preparePdfImage(att);
          if (prepared) {
            const maxImgW = Math.min(contentWidth, 140);
            const maxImgH = 95;
            const scale = Math.min(maxImgW / prepared.width, maxImgH / prepared.height, 1);
            const drawW = Math.max(12, prepared.width * scale);
            const drawH = Math.max(12, prepared.height * scale);
            ensureSpace(drawH + 6);
            try {
              doc.addImage(prepared.dataUrl, prepared.format, marginX, y, drawW, drawH);
              y += drawH + 3;
              continue;
            } catch {
              // Fall back to text label if image fails to embed
            }
          }
        }
        drawWrappedText({
          text: `[Anhang: ${att.name}]`,
          x: marginX,
          width: contentWidth,
          style: 'italic',
          size: 9,
          lineHeight: 4.5,
          color: [95, 99, 104],
        });
      }
    }

    y += 4;
  }

  // Page Footer across all pages
  const totalPages = doc.getNumberOfPages();
  const footerTitle = normalizePdfText(title || 'Matrixel Chat').slice(0, 65);
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(225, 228, 232);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 125, 132);
    doc.text(`Matrixel · ${footerTitle}`, marginX, pageHeight - 8.5);
    doc.text(`Seite ${p} von ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  const fileName = `${sanitizeFilename(title)}.pdf`;
  try {
    const pdfBlob = doc.output("blob");
    const savedNative = await saveAttachmentBlobOnAndroidNative(pdfBlob, fileName, "application/pdf");
    if (savedNative) return;
  } catch {
    // Fallback auf Browser-Download
  }
  doc.save(fileName);
}

export async function exportSingleMessageToPdf(msg: ChatMessage): Promise<void> {
  const content = (msg.content || "").trim();
  if (!content) return;
  const sender = msg.senderName || msg.modelLabel || "Matrixel KI";
  await exportConversationToPdf({
    title: `Matrixel Antwort - ${sender}`,
    messages: [msg],
  });
}
