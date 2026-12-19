import { defaultModelCapabilityRegistry } from '../../core/models/ModelCapabilityRegistry';
import type { ChatMessage } from '../../types/chat';
import { exportFileCrossPlatform, saveBlobToMatrixelHome } from '../../utils/exportFile';
// Export- & Formatierungs-Helfer für ChatMessageList

export function formatMarkdownForPdfPrint(rawMd: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inlineFmt = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:1px 5px;border-radius:4px;font-size:0.92em;">$1</code>');

  const lines = rawMd.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inList: 'ul' | 'ol' | null = null;
  let tableRows: string[][] = [];

  const flushList = () => {
    if (inList) {
      out.push(`</${inList}>`);
      inList = null;
    }
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    let html = '<table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">';
    tableRows.forEach((row, rIdx) => {
      const isSep = row.every((c) => /^[:\-\s]+$/.test(c));
      if (isSep) return;
      const tag = rIdx === 0 ? 'th' : 'td';
      const bg = rIdx === 0 ? 'background:#f1f5f9;font-weight:700;' : '';
      html += '<tr>';
      row.forEach((cell) => {
        html += `<${tag} style="${bg}border:1px solid #cbd5e1;padding:7px 10px;text-align:left;vertical-align:top;">${inlineFmt(cell.trim())}</${tag}>`;
      });
      html += '</tr>';
    });
    html += '</table>';
    out.push(html);
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
      flushList();
      const cells = trimmed.slice(1, -1).split('|');
      tableRows.push(cells);
      continue;
    } else {
      flushTable();
    }

    if (!trimmed) {
      flushList();
      out.push('<div style="height:8px;"></div>');
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      flushList();
      out.push('<hr style="border:none;border-top:1px solid #cbd5e1;margin:14px 0;" />');
      continue;
    }

    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      flushList();
      out.push(`<h1 style="font-size:20px;font-weight:700;margin:16px 0 8px;color:#0f172a;border-bottom:2px solid #e2e8f0;padding-bottom:5px;">${inlineFmt(h1[1])}</h1>`);
      continue;
    }
    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      flushList();
      out.push(`<h2 style="font-size:16.5px;font-weight:700;margin:15px 0 6px;color:#1e293b;">${inlineFmt(h2[1])}</h2>`);
      continue;
    }
    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      flushList();
      out.push(`<h3 style="font-size:14.5px;font-weight:700;margin:12px 0 4px;color:#334155;">${inlineFmt(h3[1])}</h3>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[*\-•]\s+(.+)$/);
    if (ulMatch) {
      if (inList !== 'ul') {
        flushList();
        out.push('<ul style="margin:6px 0 6px 20px;padding:0;line-height:1.55;">');
        inList = 'ul';
      }
      out.push(`<li style="margin:3px 0;">${inlineFmt(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inList !== 'ol') {
        flushList();
        out.push('<ol style="margin:6px 0 6px 20px;padding:0;line-height:1.55;">');
        inList = 'ol';
      }
      out.push(`<li style="margin:4px 0;">${inlineFmt(olMatch[1])}</li>`);
      continue;
    }

    flushList();
    out.push(`<p style="margin:5px 0;line-height:1.6;">${inlineFmt(line)}</p>`);
  }

  flushList();
  flushTable();
  return out.join('\n');
}

export function formatMessageTimestamp(timestampMs: number, locale = 'de-DE'): string {
  const d = new Date(timestampMs);
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay) {
    return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
  const datePart = d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  const timePart = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return `${datePart} ${timePart}`;
}

export function isImageModelId(modelId?: string): boolean {
  return defaultModelCapabilityRegistry.isImageGenerationModel(modelId);
}

export function extractMermaidBlocksFromText(text: string): string[] {
  if (!text || !text.includes('```mermaid')) return [];
  const blocks: string[] = [];
  const re = /(?:^|\n)```mermaid[ \t]*\r?\n([\s\S]*?)\r?\n```(?=\r?\n|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const candidate = (m[1] || '').trim();
    if (
      candidate &&
      /^(graph|flowchart)\s+(TD|TB|BT|RL|LR)\b/i.test(candidate) &&
      !candidate.includes('const ')
    ) {
      blocks.push(candidate);
    }
  }
  return blocks;
}

export async function saveMermaidSvgAsPngHelper(svgMarkup: string, toWhiteboard = false): Promise<void> {
  try {
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('SVG load error'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(800, img.naturalWidth || 900);
    canvas.height = Math.max(400, img.naturalHeight || 500);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }
    URL.revokeObjectURL(url);
    const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), 'image/png'));
    if (!pngBlob) return;
    if (toWhiteboard) {
      const file = new File([pngBlob], `diagramm-${Date.now()}.png`, { type: 'image/png' });
      window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'whiteboard' } }));
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('matrixel:whiteboard-load-file', { detail: { file } }));
      }, 140);
    } else {
      const homePng = await saveBlobToMatrixelHome(pngBlob, `Matrixel-Diagramm-${Date.now()}.png`, 'Atelier');
      if (homePng.ok) return;
      const pngUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `Matrixel-Diagramm-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(pngUrl), 2000);
    }
  } catch (err) {
    console.warn('Mermaid PNG Export fehlgeschlagen:', err);
  }
}

export function extractMarkdownTablesFromText(text: string): string[][][] {
  if (!text || !text.includes('|')) return [];
  const lines = text.split(/\r?\n/);
  const tables: string[][][] = [];
  let current: string[][] = [];
  let hasSeparator = false;
  const flush = () => {
    if (current.length >= 2 && hasSeparator) tables.push(current);
    current = [];
    hasSeparator = false;
  };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('|') && line.endsWith('|') && line.length > 2) {
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) {
        hasSeparator = true;
        continue;
      }
      current.push(cells);
    } else {
      flush();
    }
  }
  flush();
  return tables;
}

export function exportTableCsvHelper(table: string[][], msgId: string, tableIdx: number): void {
  const csvRows = table.map((row) =>
    row
      .map((cell) => {
        const clean = cell.replace(/\*\*/g, '').replace(/`/g, '').replace(/"/g, '""');
        return `"${clean}"`;
      })
      .join(';')
  );
  const csvContent = '\uFEFF' + csvRows.join('\r\n');
  void exportFileCrossPlatform(
    `Matrixel-Tabelle-${msgId.slice(0, 6)}-${tableIdx + 1}.csv`,
    csvContent,
    'text/csv;charset=utf-8',
    'Dokumente'
  );
}

export function exportSingleMessageMdHelper(msg: ChatMessage): void {
  const content = (msg.content || '').trim();
  if (!content) return;
  const stamp = new Date(msg.createdAt || Date.now()).toISOString().slice(0, 16).replace('T', '_').replace(/:/g, '-');
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Matrixel-Antwort-${stamp}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function exportSingleMessagePdfHelper(msg: ChatMessage): Promise<void> {
  const content = (msg.content || '').trim();
  if (!content) return;
  const { exportSingleMessageToPdf } = await import('../../services/pdfExport');
  await exportSingleMessageToPdf(msg);
}
