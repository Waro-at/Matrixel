import type { Attachment } from '../types/chat';

export type DocumentToolFormat = 'pdf' | 'csv' | 'md' | 'txt' | 'json' | 'html';

const PURE_IMAGE_MODEL_REGEX =
  /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image|nano-banana|seedream/i;

export function isPureImageGenerationModel(provider: string, model: string): boolean {
  const p = (provider || '').trim().toLowerCase();
  if (p !== 'openrouter' && p !== 'openai') return false;
  return PURE_IMAGE_MODEL_REGEX.test((model || '').trim().toLowerCase());
}

export const CREATE_DOCUMENT_GEMINI_DECLARATION: Record<string, unknown> = {
  name: 'create_document',
  description:
    'Erstellt eine herunterladbare Datei (PDF, CSV, Markdown, TXT, JSON oder HTML) mit sauberem Inhalt und stellt sie direkt als Datei-Karte im Chat zum 1-Tipp-Download bereit.',
  parameters: {
    type: 'OBJECT',
    properties: {
      title: {
        type: 'STRING',
        description: 'Dokumenttitel bzw. Hauptüberschrift des Dokuments.',
      },
      filename: {
        type: 'STRING',
        description:
          'Gewünschter Dateiname inkl. Dateiendung (z. B. "checkliste.pdf", "tabelle.csv", "notiz.md").',
      },
      format: {
        type: 'STRING',
        description:
          'Optionales Dateiformat: "pdf", "csv", "md", "txt", "json" oder "html". Standardmäßig aus der Dateiendung abgeleitet (Fallback: "pdf").',
      },
      content: {
        type: 'STRING',
        description:
          'Vollständiger, sauber strukturierter Inhalt des Dokuments (bei PDF gern mit Markdown-Überschriften #, ##, ###, Listen und Trennlinien ---).',
      },
    },
    required: ['title', 'filename', 'content'],
  },
};

export const CREATE_DOCUMENT_OPENAI_TOOL: Record<string, unknown> = {
  type: 'function',
  function: {
    name: 'create_document',
    description:
      'Erstellt eine herunterladbare Datei (PDF, CSV, Markdown, TXT, JSON oder HTML) und stellt sie direkt als Datei-Karte im Chat bereit. WICHTIG: Rufe dieses Werkzeug NUR DANN auf, wenn der Nutzer ausdrücklich eine herunterladbare Datei (z. B. PDF, CSV, Datei-Download) verlangt. Rufe es NIEMALS ungefragt auf, wenn der Nutzer nur über To-Do-Listen, Notizen, das Board oder Ideen spricht!',
    parameters: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Dokumenttitel bzw. Hauptüberschrift des Dokuments.',
        },
        filename: {
          type: 'string',
          description:
            'Gewünschter Dateiname inkl. Endung (z. B. "checkliste.pdf", "tabelle.csv", "notiz.md").',
        },
        format: {
          type: 'string',
          enum: ['pdf', 'csv', 'md', 'txt', 'json', 'html'],
          description:
            'Optionales Zielformat ("pdf", "csv", "md", "txt", "json" oder "html"). Fallback aus Dateiendung oder "pdf".',
        },
        content: {
          type: 'string',
          description:
            'Vollständiger strukturierter Inhalt des Dokuments (für PDF inkl. Markdown-Struktur wie #, ##, ###, Aufzählungen und ---).',
        },
      },
      required: ['title', 'filename', 'content'],
    },
  },
};

export const CREATE_DOCUMENT_SYSTEM_HINT =
  'Dokument-Erstellung: Du hast Zugriff auf das Werkzeug `create_document` (für PDF, CSV, Markdown, TXT, JSON und HTML). WICHTIG: Rufe `create_document` NUR DANN auf, wenn der Nutzer ausdrücklich eine herunterladbare Datei (PDF, CSV, TXT, MD) verlangt. Rufe `create_document` NIEMALS ungefragt auf, wenn der Nutzer nur To-Dos, Notizen oder Listen im Chat/Board bespricht!';

function resolveFormat(rawFormat: unknown, rawFilename: string): DocumentToolFormat {
  const normalized = typeof rawFormat === 'string' ? rawFormat.trim().toLowerCase().replace(/^\./, '') : '';
  if (
    normalized === 'pdf' ||
    normalized === 'csv' ||
    normalized === 'md' ||
    normalized === 'txt' ||
    normalized === 'json' ||
    normalized === 'html'
  ) {
    return normalized;
  }
  const extMatch = /\.([a-z0-9]+)$/i.exec(rawFilename.trim());
  const ext = extMatch?.[1]?.toLowerCase() ?? '';
  if (ext === 'pdf' || ext === 'csv' || ext === 'md' || ext === 'txt' || ext === 'json' || ext === 'html') {
    return ext;
  }
  if (ext === 'markdown') return 'md';
  if (ext === 'htm') return 'html';
  return 'pdf';
}

function sanitizeFilename(rawName: string, fallbackTitle: string, format: DocumentToolFormat): string {
  const base = (rawName || fallbackTitle || 'matrixel-dokument')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .replace(/\.+$/g, '');
  const withoutExt = base.replace(/\.(pdf|csv|md|markdown|txt|json|html|htm)$/i, '');
  const safeBase = (withoutExt || 'matrixel-dokument').slice(0, 80);
  return `${safeBase}.${format}`;
}

function mimeTypeForFormat(format: DocumentToolFormat): string {
  switch (format) {
    case 'pdf':
      return 'application/pdf';
    case 'csv':
      return 'text/csv;charset=utf-8';
    case 'md':
      return 'text/markdown;charset=utf-8';
    case 'txt':
      return 'text/plain;charset=utf-8';
    case 'json':
      return 'application/json;charset=utf-8';
    case 'html':
      return 'text/html;charset=utf-8';
  }
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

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
    .replace(/[\u2713\u2714\u2705]/g, '[OK]')
    .replace(/[\u2717\u2715\u2716\u274C]/g, '[X]')
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
    .replace(/[^\x09\x0A\x20-\xFF\u20AC]/g, '');
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
    .replace(/(^|[^_])_([^_\n]+)_(?!_)/g, '$1$2')
    .replace(/~~([^~]+)~~/g, '$1');
}

async function buildPdfBase64(title: string, content: string): Promise<string> {
  const { jsPDF } = await import('jspdf');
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
  const marginBottom = 20;
  const contentWidth = pageWidth - marginX * 2;
  const maxY = pageHeight - marginBottom;

  let y = marginTop;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > maxY) {
      doc.addPage();
      y = marginTop;
    }
  };

  const drawWrapped = (opts: {
    text: string;
    x: number;
    width: number;
    style?: 'normal' | 'bold' | 'italic';
    size: number;
    lineHeight: number;
    color: [number, number, number];
  }) => {
    const clean = normalizePdfText(opts.text);
    if (!clean) {
      y += opts.lineHeight * 0.55;
      return;
    }
    doc.setFont('helvetica', opts.style ?? 'normal');
    doc.setFontSize(opts.size);
    doc.setTextColor(opts.color[0], opts.color[1], opts.color[2]);
    const lines = doc.splitTextToSize(clean, opts.width) as string[];
    for (const line of lines) {
      ensureSpace(opts.lineHeight);
      doc.text(line, opts.x, y);
      y += opts.lineHeight;
    }
  };

  // Fetter Titelkopf + dezente Trennlinie
  drawWrapped({
    text: title || 'Matrixel Dokument',
    x: marginX,
    width: contentWidth,
    style: 'bold',
    size: 16,
    lineHeight: 7,
    color: [24, 28, 36],
  });
  y += 1.5;
  doc.setDrawColor(190, 200, 215);
  doc.setLineWidth(0.4);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  const rawLines = (content || '').replace(/\r\n/g, '\n').split('\n');
  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      y += 2.6;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      ensureSpace(5);
      y += 1.5;
      doc.setDrawColor(210, 215, 224);
      doc.setLineWidth(0.3);
      doc.line(marginX, y, pageWidth - marginX, y);
      y += 4;
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = stripInlineMarkdown(headingMatch[2]);
      y += level === 1 ? 3 : 2;
      const size = level === 1 ? 13.5 : level === 2 ? 12 : 10.8;
      const lineHeight = level === 1 ? 6 : level === 2 ? 5.4 : 5;
      drawWrapped({
        text: headingText,
        x: marginX,
        width: contentWidth,
        style: 'bold',
        size,
        lineHeight,
        color: [24, 28, 36],
      });
      y += 1;
      continue;
    }

    const bulletMatch = /^(\s*)([-*])\s+(.+)$/.exec(rawLine);
    const numberedMatch = /^(\s*)(\d+[.)])\s+(.+)$/.exec(rawLine);
    if (bulletMatch || numberedMatch) {
      const indentSpaces = (bulletMatch?.[1] ?? numberedMatch?.[1] ?? '').length;
      const level = Math.min(3, Math.floor(indentSpaces / 2));
      const marker = bulletMatch ? '-' : (numberedMatch?.[2] ?? '1.');
      const itemText = stripInlineMarkdown(bulletMatch?.[3] ?? numberedMatch?.[3] ?? trimmed);
      const itemX = marginX + level * 5;
      const textX = itemX + (bulletMatch ? 4.5 : 7);
      const itemWidth = contentWidth - (textX - marginX);

      const cleanItem = normalizePdfText(itemText);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      const wrapped = doc.splitTextToSize(cleanItem, itemWidth) as string[];
      const lineH = 4.9;
      ensureSpace(lineH);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(55, 65, 81);
      doc.text(marker, itemX, y);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(31, 35, 42);
      for (const line of wrapped) {
        ensureSpace(lineH);
        doc.text(line, textX, y);
        y += lineH;
      }
      continue;
    }

    drawWrapped({
      text: stripInlineMarkdown(rawLine),
      x: marginX,
      width: contentWidth,
      style: 'normal',
      size: 10,
      lineHeight: 4.9,
      color: [31, 35, 42],
    });
  }

  // Fußzeile auf allen Seiten
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(225, 228, 232);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(115, 120, 128);
    doc.text(
      `Erstellt mit Matrixel · Seite ${p} von ${totalPages}`,
      pageWidth / 2,
      pageHeight - 8.5,
      { align: 'center' }
    );
  }

  const dataUri = doc.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  return commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : '';
}

export async function generateDocumentAttachment(
  args: Record<string, unknown>
): Promise<Attachment> {
  const title =
    typeof args.title === 'string' && args.title.trim()
      ? args.title.trim()
      : 'Matrixel Dokument';
  const rawFilename = typeof args.filename === 'string' ? args.filename.trim() : '';
  const format = resolveFormat(args.format, rawFilename);
  const name = sanitizeFilename(rawFilename, title, format);
  const content = typeof args.content === 'string' ? args.content : '';
  const mimeType = mimeTypeForFormat(format);

  let dataBase64: string;
  if (format === 'pdf') {
    dataBase64 = await buildPdfBase64(title, content);
  } else {
    const payloadText = format === 'csv' ? `\uFEFF${content}` : content;
    dataBase64 = encodeUtf8ToBase64(payloadText);
  }

  const id = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    name,
    mimeType,
    dataBase64,
  };
}