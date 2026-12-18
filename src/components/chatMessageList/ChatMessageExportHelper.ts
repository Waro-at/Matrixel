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
  return modelId === 'gemini-3.1-flash-lite-image' || modelId === 'gemini-nano-banana-2.1';
}
