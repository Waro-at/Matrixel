/**
 * Leichtgewichtiger Zero-Dependency Mermaid-Diagramm-Renderer (Etappe 2C)
 */

interface MermaidNode {
  id: string;
  label: string;
  shape: 'rect' | 'round' | 'diamond';
}

interface MermaidEdge {
  from: string;
  to: string;
  label?: string;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseNodeToken(raw: string, nodeMap: Map<string, MermaidNode>): string {
  const token = raw.trim();
  const m = token.match(/^([A-Za-z0-9_äöüÄÖÜß-]+)\s*(?:\[\(?([^\]\)]+)\)?\]|\(([^)]+)\)|\{([^}]+)\})?$/);
  if (!m) {
    const fallbackId = token.replace(/[^A-Za-z0-9_-]/g, '_') || 'N';
    if (!nodeMap.has(fallbackId)) {
      nodeMap.set(fallbackId, { id: fallbackId, label: token, shape: 'rect' });
    }
    return fallbackId;
  }
  const id = m[1];
  const label = (m[2] || m[3] || m[4] || '').trim();
  const shape: 'rect' | 'round' | 'diamond' = m[4] ? 'diamond' : m[3] ? 'round' : 'rect';
  const existing = nodeMap.get(id);
  if (!existing) {
    nodeMap.set(id, { id, label: label || id, shape });
  } else if (label && existing.label === existing.id) {
    existing.label = label;
    existing.shape = shape;
  }
  return id;
}

export function renderMermaidToSvg(code: string): string {
  const lines = code
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));

  let isHorizontal = false;
  const nodeMap = new Map<string, MermaidNode>();
  const edges: MermaidEdge[] = [];

  for (const line of lines) {
    if (/^(graph|flowchart)\s+(LR|RL)/i.test(line)) {
      isHorizontal = true;
      continue;
    }
    if (/^(graph|flowchart|sequenceDiagram|mindmap|stateDiagram)/i.test(line)) {
      continue;
    }
    if (/^(subgraph|end|style|classDef|class|click)\b/i.test(line)) {
      continue;
    }

    const edgeMatch = line.match(
      /^(.+?)\s*(?:-->|---|==>|-\.->|--\s+[^-]+\s+-->)\s*(?:\|([^|]+)\|\s*)?(.+?)(?:\s*:\s*(.+))?$/
    );
    if (edgeMatch) {
      const fromId = parseNodeToken(edgeMatch[1], nodeMap);
      const toId = parseNodeToken(edgeMatch[3], nodeMap);
      const edgeLabel = (edgeMatch[2] || edgeMatch[4] || '').trim();
      edges.push({ from: fromId, to: toId, ...(edgeLabel ? { label: edgeLabel } : {}) });
    } else {
      parseNodeToken(line.replace(/;$/, ''), nodeMap);
    }
  }

  const nodes = Array.from(nodeMap.values());
  if (nodes.length === 0) return '';

  const levels = new Map<string, number>();
  nodes.forEach((n) => levels.set(n.id, 0));
  for (let iter = 0; iter < Math.min(nodes.length + 2, 16); iter++) {
    for (const e of edges) {
      const lFrom = levels.get(e.from) ?? 0;
      const lTo = levels.get(e.to) ?? 0;
      if (e.from !== e.to && lTo <= lFrom) {
        levels.set(e.to, lFrom + 1);
      }
    }
  }

  const layers = new Map<number, MermaidNode[]>();
  for (const n of nodes) {
    const lv = levels.get(n.id) ?? 0;
    const arr = layers.get(lv) ?? [];
    arr.push(n);
    layers.set(lv, arr);
  }

  const sortedLayerKeys = Array.from(layers.keys()).sort((a, b) => a - b);
  const maxPerLayer = Math.max(1, ...Array.from(layers.values()).map((a) => a.length));

  const nodeW = 190;
  const nodeH = 54;
  const gapMain = isHorizontal ? 250 : 105;
  const gapCross = isHorizontal ? 92 : 220;

  const width = isHorizontal
    ? Math.max(420, sortedLayerKeys.length * gapMain + 80)
    : Math.max(420, maxPerLayer * gapCross + 80);
  const height = isHorizontal
    ? Math.max(200, maxPerLayer * gapCross + 80)
    : Math.max(200, sortedLayerKeys.length * gapMain + 80);

  const coords = new Map<string, { cx: number; cy: number }>();
  sortedLayerKeys.forEach((lvKey, layerIdx) => {
    const group = layers.get(lvKey) ?? [];
    group.forEach((n, idxInLayer) => {
      if (isHorizontal) {
        const cx = 50 + layerIdx * gapMain + nodeW / 2;
        const totalH = group.length * gapCross;
        const startY = (height - totalH) / 2 + gapCross / 2;
        const cy = startY + idxInLayer * gapCross;
        coords.set(n.id, { cx, cy });
      } else {
        const cy = 44 + layerIdx * gapMain + nodeH / 2;
        const totalW = group.length * gapCross;
        const startX = (width - totalW) / 2 + gapCross / 2;
        const cx = startX + idxInLayer * gapCross;
        coords.set(n.id, { cx, cy });
      }
    });
  });

  const svgParts: string[] = [];
  svgParts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${width}px;height:auto;background:#0f172a;border-radius:16px;font-family:system-ui,-apple-system,sans-serif;">`
  );
  svgParts.push(`
    <defs>
      <marker id="mx-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
      </marker>
    </defs>
  `);

  for (const e of edges) {
    const p1 = coords.get(e.from);
    const p2 = coords.get(e.to);
    if (!p1 || !p2) continue;
    let x1 = p1.cx;
    let y1 = p1.cy;
    let x2 = p2.cx;
    let y2 = p2.cy;
    if (isHorizontal) {
      x1 += nodeW / 2;
      x2 -= nodeW / 2 + 4;
    } else {
      y1 += nodeH / 2;
      y2 -= nodeH / 2 + 4;
    }
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    svgParts.push(
      `<path d="M ${x1} ${y1} Q ${mx} ${y1}, ${mx} ${my} T ${x2} ${y2}" fill="none" stroke="#38bdf8" stroke-width="2.2" marker-end="url(#mx-arrow)" />`
    );
    if (e.label) {
      const lbl = escapeXml(e.label.slice(0, 28));
      const bw = Math.max(36, lbl.length * 7 + 14);
      svgParts.push(
        `<rect x="${mx - bw / 2}" y="${my - 11}" width="${bw}" height="20" rx="6" fill="#1e293b" stroke="#475569" stroke-width="1" />`
      );
      svgParts.push(
        `<text x="${mx}" y="${my + 3}" text-anchor="middle" fill="#bae6fd" font-size="11" font-weight="600">${lbl}</text>`
      );
    }
  }

  for (const n of nodes) {
    const pos = coords.get(n.id);
    if (!pos) continue;
    const x = pos.cx - nodeW / 2;
    const y = pos.cy - nodeH / 2;
    const rx = n.shape === 'round' ? 26 : n.shape === 'diamond' ? 6 : 12;
    const strokeCol = n.shape === 'diamond' ? '#f59e0b' : '#10b981';
    svgParts.push(
      `<rect x="${x}" y="${y}" width="${nodeW}" height="${nodeH}" rx="${rx}" fill="#1e293b" stroke="${strokeCol}" stroke-width="2" />`
    );
    const cleanLabel = escapeXml(n.label.length > 26 ? n.label.slice(0, 25) + '…' : n.label);
    svgParts.push(
      `<text x="${pos.cx}" y="${pos.cy + 5}" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="600">${cleanLabel}</text>`
    );
  }

  svgParts.push('</svg>');
  return svgParts.join('\n');
}
