/**
 * Lokaler Leichtgewichts-PDF-Text-Extraktor (Etappe 2D)
 * Extrahiert lesbaren Text direkt lokal im Browser aus PDF-Binärdaten (inkl. FlateDecode-Streams),
 * damit auch lokale Ollama-Modelle auf der RX 9070 XT angehängte PDF-Dateien im Volltext verstehen.
 */

async function inflateRawStream(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      void writer.write(bytes as unknown as BufferSource);
      void writer.close();
      const resp = new Response(ds.readable);
      const ab = await resp.arrayBuffer();
      return new Uint8Array(ab);
    } catch {
      // Nächstes Format probieren
    }
  }
  return null;
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, ' ')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractTextOperatorsFromChunk(chunkStr: string): string[] {
  const pieces: string[] = [];
  // 1. (Text) Tj
  const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = tjRegex.exec(chunkStr)) !== null) {
    const t = decodePdfLiteralString(m[1]).trim();
    if (t) pieces.push(t);
  }
  // 2. [(Text) -20 (weiter)] TJ
  const tjArrRegex = /\[([^\]]+)\]\s*TJ/g;
  while ((m = tjArrRegex.exec(chunkStr)) !== null) {
    const inner = m[1];
    const strRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let sm: RegExpExecArray | null;
    const row: string[] = [];
    while ((sm = strRegex.exec(inner)) !== null) {
      row.push(decodePdfLiteralString(sm[1]));
    }
    const joined = row.join('').trim();
    if (joined) pieces.push(joined);
  }
  return pieces;
}

export async function extractLocalPdfText(file: File, maxChars = 48000): Promise<string> {
  try {
    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    const latin1 = new TextDecoder('latin1').decode(bytes);
    const collected: string[] = [];

    // Direkte unkomprimierte Text-Operatoren sammeln
    collected.push(...extractTextOperatorsFromChunk(latin1));

    // Komprimierte stream ... endstream Blöcke dekomprimieren
    let searchPos = 0;
    let streamCount = 0;
    while (searchPos < latin1.length && streamCount < 120) {
      const sIdx = latin1.indexOf('stream', searchPos);
      if (sIdx === -1) break;
      let dataStart = sIdx + 6;
      if (latin1[dataStart] === '\r' && latin1[dataStart + 1] === '\n') dataStart += 2;
      else if (latin1[dataStart] === '\n' || latin1[dataStart] === '\r') dataStart += 1;

      const eIdx = latin1.indexOf('endstream', dataStart);
      if (eIdx === -1) break;
      searchPos = eIdx + 9;
      streamCount += 1;

      const streamBytes = bytes.slice(dataStart, eIdx);
      if (streamBytes.length > 16 && streamBytes.length < 2 * 1024 * 1024) {
        const inflated = await inflateRawStream(streamBytes);
        if (inflated && inflated.length > 0) {
          const decoded = new TextDecoder('latin1').decode(inflated);
          if (decoded.includes('Tj') || decoded.includes('TJ')) {
            collected.push(...extractTextOperatorsFromChunk(decoded));
          }
        }
      }
    }

    const combined = collected
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    return combined.slice(0, maxChars);
  } catch (err) {
    console.warn('Lokale PDF-Text-Extraktion fehlgeschlagen:', err);
    return '';
  }
}
