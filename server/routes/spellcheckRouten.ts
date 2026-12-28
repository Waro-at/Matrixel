import { spawn } from 'child_process';
import fs from 'fs';
import type { Express, Request, Response } from 'express';

export function registerSpellcheckRoutes(app: Express): void {
  // =========================================================================
  // Spellcheck Suggestions API (local aspell/hunspell -> LanguageTool -> offline fuzzy)
  // =========================================================================
  const SPELLCHECK_LANG_MAP: Record<
    string,
    { lt: string; aspell: string; hunspell: string; dictFiles: string[] }
  > = {
    de: {
      lt: 'de-DE',
      aspell: 'de',
      hunspell: 'de_DE',
      dictFiles: ['/usr/share/dict/ngerman', '/usr/share/dict/german'],
    },
    en: {
      lt: 'en-US',
      aspell: 'en',
      hunspell: 'en_US',
      dictFiles: ['/usr/share/dict/american-english', '/usr/share/dict/words'],
    },
    fr: { lt: 'fr', aspell: 'fr', hunspell: 'fr_FR', dictFiles: ['/usr/share/dict/french'] },
    es: { lt: 'es', aspell: 'es', hunspell: 'es_ES', dictFiles: ['/usr/share/dict/spanish'] },
    it: { lt: 'it', aspell: 'it', hunspell: 'it_IT', dictFiles: ['/usr/share/dict/italian'] },
    nl: { lt: 'nl', aspell: 'nl', hunspell: 'nl_NL', dictFiles: ['/usr/share/dict/dutch'] },
    pl: { lt: 'pl-PL', aspell: 'pl', hunspell: 'pl_PL', dictFiles: ['/usr/share/dict/polish'] },
    pt: { lt: 'pt-PT', aspell: 'pt', hunspell: 'pt_PT', dictFiles: ['/usr/share/dict/portuguese'] },
    uk: { lt: 'uk-UA', aspell: 'uk', hunspell: 'uk_UA', dictFiles: [] },
    ru: { lt: 'ru-RU', aspell: 'ru', hunspell: 'ru_RU', dictFiles: [] },
    tr: { lt: 'tr', aspell: 'tr', hunspell: 'tr_TR', dictFiles: [] },
    ja: { lt: 'ja-JP', aspell: 'en', hunspell: 'en_US', dictFiles: [] },
    zh: { lt: 'zh-CN', aspell: 'en', hunspell: 'en_US', dictFiles: [] },
  };

  const OFFLINE_CORE_WORDS: Record<string, string[]> = {
    de: [
      'Haus', 'Hauses', 'Häuser', 'Hauer', 'Haar', 'Hand', 'Halt', 'Hallo', 'Hilfe', 'Heute',
      'Morgen', 'Abend', 'Nacht', 'Danke', 'Bitte', 'Gerne', 'Wasser', 'Wetter', 'Welt',
      'Wort', 'Wörter', 'Sprache', 'Schreiben', 'Lesen', 'Frage', 'Antwort', 'Nachricht',
      'Computer', 'Rechner', 'Server', 'Netzwerk', 'Datei', 'Ordner', 'Bild', 'Bilder',
      'Fehler', 'Problem', 'Lösung', 'Beispiel', 'Programm', 'Funktion', 'Einstellung',
      'Einstellungen', 'Konferenz', 'Verbindung', 'Sicherheit', 'Passwort', 'Speichern',
      'Senden', 'Suchen', 'Finden', 'Öffnen', 'Schließen', 'Starten', 'Beenden', 'Wecken',
      'schnell', 'langsam', 'richtig', 'falsch', 'wichtig', 'einfach', 'schwer', 'gut',
      'besser', 'beste', 'groß', 'klein', 'neu', 'alt', 'heute', 'morgen', 'gestern',
      'immer', 'oft', 'manchmal', 'selten', 'nie', 'hier', 'dort', 'jetzt', 'bald',
      'vielleicht', 'wirklich', 'eigentlich', 'natürlich', 'zusammen', 'allein', 'wieder',
    ],
    en: [
      'house', 'houses', 'home', 'help', 'hello', 'thanks', 'please', 'today', 'tomorrow',
      'message', 'answer', 'question', 'language', 'spelling', 'correct', 'correction',
      'computer', 'server', 'network', 'file', 'folder', 'image', 'error', 'problem',
      'solution', 'example', 'settings', 'conference', 'connection', 'security', 'password',
      'save', 'send', 'search', 'open', 'close', 'start', 'stop', 'wake', 'quick', 'simple',
      'important', 'better', 'great', 'right', 'wrong', 'always', 'never', 'really', 'together',
    ],
  };

  const spellcheckCache = new Map<string, { suggestions: string[]; source: string; expiresAt: number }>();
  const systemDictWordCache = new Map<string, string[]>();

  const loadOfflineDictWords = (langKey: string): string[] => {
    const cached = systemDictWordCache.get(langKey);
    if (cached) return cached;
    const info = SPELLCHECK_LANG_MAP[langKey] ?? SPELLCHECK_LANG_MAP.en;
    const words: string[] = [...(OFFLINE_CORE_WORDS[langKey] ?? OFFLINE_CORE_WORDS.en)];
    for (const filePath of info.dictFiles) {
      try {
        if (fs.existsSync(filePath)) {
          const raw = fs.readFileSync(filePath, 'utf8');
          const lines = raw.split(/\r?\n/);
          for (const line of lines) {
            const w = line.trim();
            if (w.length >= 2 && w.length <= 32 && !w.includes("'")) {
              words.push(w);
            }
          }
          break;
        }
      } catch {
        // Ignore unreadable system dict
      }
    }
    systemDictWordCache.set(langKey, words);
    return words;
  };

  const damerauLevenshtein = (a: string, b: string, maxDist = 2): number => {
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    if (la === 0) return lb;
    if (lb === 0) return la;

    const d: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
    for (let i = 0; i <= la; i++) d[i][0] = i;
    for (let j = 0; j <= lb; j++) d[0][j] = j;

    for (let i = 1; i <= la; i++) {
      let rowMin = maxDist + 1;
      for (let j = 1; j <= lb; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          val = Math.min(val, d[i - 2][j - 2] + 1);
        }
        d[i][j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxDist) return maxDist + 1;
    }
    return d[la][lb];
  };

  const matchWordCase = (original: string, candidate: string): string => {
    if (!original || !candidate) return candidate;
    const first = original[0];
    if (first === first.toUpperCase() && first !== first.toLowerCase()) {
      return candidate[0].toUpperCase() + candidate.slice(1);
    }
    return candidate;
  };

  const getOfflineFuzzySuggestions = (word: string, langKey: string): string[] => {
    const lowerTarget = word.toLowerCase();
    const dict = loadOfflineDictWords(langKey);
    const seen = new Set<string>();
    const scored: Array<{ word: string; dist: number; lenDiff: number }> = [];

    for (const entry of dict) {
      const lowerEntry = entry.toLowerCase();
      if (lowerEntry === lowerTarget) {
        // Exact match in dictionary -> no misspelling
        return [];
      }
      if (Math.abs(lowerEntry.length - lowerTarget.length) > 2) continue;
      const dist = damerauLevenshtein(lowerTarget, lowerEntry, 2);
      if (dist <= 2) {
        const formatted = matchWordCase(word, entry);
        const key = formatted.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          scored.push({
            word: formatted,
            dist,
            lenDiff: Math.abs(entry.length - word.length),
          });
        }
      }
    }

    scored.sort((x, y) => x.dist - y.dist || x.lenDiff - y.lenDiff || x.word.localeCompare(y.word));
    return scored.slice(0, 4).map((s) => s.word);
  };

  const parseIspellPipeOutput = (stdout: string): { recognized: boolean; suggestions: string[] } => {
    const lines = stdout.split(/\r?\n/);
    for (const line of lines) {
      if (line.startsWith('*') || line.startsWith('+') || line.startsWith('-')) {
        return { recognized: true, suggestions: [] };
      }
      if (line.startsWith('&')) {
        const colonIdx = line.indexOf(':');
        if (colonIdx !== -1) {
          const list = line
            .slice(colonIdx + 1)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          return { recognized: false, suggestions: list.slice(0, 4) };
        }
      }
      if (line.startsWith('#')) {
        return { recognized: false, suggestions: [] };
      }
    }
    return { recognized: false, suggestions: [] };
  };

  const runLocalSpellBinary = (
    binary: 'aspell' | 'hunspell',
    args: string[],
    word: string
  ): Promise<{ available: boolean; recognized: boolean; suggestions: string[] }> =>
    new Promise((resolve) => {
      let settled = false;
      const done = (result: { available: boolean; recognized: boolean; suggestions: string[] }) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(binary, args, {
          shell: false,
          stdio: ['pipe', 'pipe', 'ignore'],
        });
      } catch {
        done({ available: false, recognized: false, suggestions: [] });
        return;
      }

      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore kill errors
        }
        done({ available: false, recognized: false, suggestions: [] });
      }, 800);

      let stdout = '';
      child.stdout?.on('data', (chunk: Buffer | string) => {
        if (stdout.length < 16384) {
          stdout += chunk.toString();
        }
      });

      child.on('error', () => {
        clearTimeout(timer);
        done({ available: false, recognized: false, suggestions: [] });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0 || !stdout.trim()) {
          done({ available: false, recognized: false, suggestions: [] });
          return;
        }
        const parsed = parseIspellPipeOutput(stdout);
        done({ available: true, ...parsed });
      });

      try {
        // Leading '^' escapes the word in Ispell/Aspell/Hunspell pipe mode so no control commands can execute
        child.stdin?.write(`^${word}\n`);
        child.stdin?.end();
      } catch {
        clearTimeout(timer);
        done({ available: false, recognized: false, suggestions: [] });
      }
    });

  const fetchLanguageToolSuggestions = async (
    _word: string,
    _ltLang: string
  ): Promise<string[] | null> => {
    return null;
  };
  const _disabledUpstreamLanguageTool = async (word: string, ltLang: string): Promise<string[] | null> => {
    try {
      const form = new URLSearchParams();
      form.set('text', word);
      form.set('language', ltLang);
      const upstream = await fetch('https://api.languagetool.org/v2/check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
          Accept: 'application/json',
        },
        body: form.toString(),
        redirect: 'manual',
        signal: AbortSignal.timeout(1500),
      });
      if (!upstream.ok) return null;
      const data = (await upstream.json()) as {
        matches?: Array<{ replacements?: Array<{ value?: string }> }>;
      };
      const out: string[] = [];
      const seen = new Set<string>([word.toLowerCase()]);
      for (const match of data.matches ?? []) {
        for (const rep of match.replacements ?? []) {
          const val = typeof rep.value === 'string' ? rep.value.trim() : '';
          if (!val) continue;
          const lower = val.toLowerCase();
          if (seen.has(lower)) continue;
          seen.add(lower);
          out.push(val);
          if (out.length >= 4) return out;
        }
      }
      return out;
    } catch {
      return null;
    }
  };

  app.post('/api/spellcheck', async (req: Request, res: Response) => {
    const rawWord = typeof req.body?.word === 'string' ? req.body.word.trim() : '';
    const rawLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : 'de';

    if (
      !rawWord ||
      rawWord.length < 2 ||
      rawWord.length > 64 ||
      !/^[\p{L}\p{M}][\p{L}\p{M}\p{N}'’-]*$/u.test(rawWord)
    ) {
      res.status(200).json({ suggestions: [], source: 'invalid' });
      return;
    }

    const baseLang = rawLang.split(/[-_]/)[0] || 'de';
    const langKey = Object.prototype.hasOwnProperty.call(SPELLCHECK_LANG_MAP, baseLang)
      ? baseLang
      : 'en';
    const langInfo = SPELLCHECK_LANG_MAP[langKey];

    const cacheKey = `${langKey}:${rawWord}`;
    const cached = spellcheckCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ suggestions: cached.suggestions, source: cached.source });
      return;
    }

    const storeAndSend = (suggestions: string[], source: string) => {
      const cleaned = Array.from(
        new Set(
          suggestions
            .map((s) => s.trim())
            .filter((s) => s.length > 0 && s.toLowerCase() !== rawWord.toLowerCase())
        )
      ).slice(0, 4);

      if (spellcheckCache.size >= 500) {
        const firstKey = spellcheckCache.keys().next().value;
        if (firstKey) spellcheckCache.delete(firstKey);
      }
      spellcheckCache.set(cacheKey, {
        suggestions: cleaned,
        source,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      res.json({ suggestions: cleaned, source });
    };

    // 1. Try local Linux aspell first
    const aspellRes = await runLocalSpellBinary(
      'aspell',
      ['-a', '--encoding=utf-8', '-l', langInfo.aspell],
      rawWord
    );
    if (aspellRes.available) {
      storeAndSend(aspellRes.recognized ? [] : aspellRes.suggestions, 'aspell');
      return;
    }

    // 2. Try local Linux hunspell next
    const hunspellRes = await runLocalSpellBinary(
      'hunspell',
      ['-a', '-i', 'utf-8', '-d', langInfo.hunspell],
      rawWord
    );
    if (hunspellRes.available) {
      storeAndSend(hunspellRes.recognized ? [] : hunspellRes.suggestions, 'hunspell');
      return;
    }

    // 3. Try public LanguageTool API (1.5s timeout)
    const ltSuggestions = await fetchLanguageToolSuggestions(rawWord, langInfo.lt);
    if (ltSuggestions !== null) {
      storeAndSend(ltSuggestions, 'languagetool');
      return;
    }

    // 4. Pure offline fuzzy fallback (system /usr/share/dict + core dictionary)
    const offlineSuggestions = getOfflineFuzzySuggestions(rawWord, langKey);
    storeAndSend(offlineSuggestions, 'offline-dict');
  });

}
