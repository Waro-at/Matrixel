import { GoogleGenAI } from '@google/genai';
import { getApiKey } from '../../services/secureKeyStore';
import { exportFileCrossPlatform } from '../../utils/exportFile';

export interface SkizzenSpiegelAnfrage {
  imageDataUrl: string;
  pageTitle: string;
  folderName: string;
  myThoughts: string;
}

export class PhilosophieSpiegelDienst {
  private baueSpiegelPrompt(req: SkizzenSpiegelAnfrage): string {
    return [
      'Du bist ein warmherziger, tiefblickender Philosoph, Erkenntnistheoretiker und anschaulicher Erklärer.',
      'Der Nutzer hat eine eigene philosophische oder konzeptionelle Handskizze gezeichnet.',
      `Mappe: "${req.folderName}" | Blatt-Titel: "${req.pageTitle}"`,
      req.myThoughts.trim()
        ? `Eigene Gedanken des Zeichners zum Blatt:\n"${req.myThoughts.trim()}"`
        : 'Der Zeichner hat noch keinen Begleittext eingegeben – lies die gesamte Idee direkt aus der Zeichnung, den Begriffen, Achsen, Pfeilen und Farben.',
      '',
      'Erstelle eine klare, lebendige und FÜR JEDEN MENSCHEN VERSTÄNDLICHE Dokumentation dieser Skizze in genau diesen 3 Abschnitten (auf Deutsch):',
      '',
      '### 1. Was die Skizze zeigt (Geometrie, Fluss & Farbwahl)',
      'Beschreibe präzise die räumliche Anordnung, Achsen, Symbole, Pfeilrichtungen und warum bestimmte Farben gewählt wurden (Farbsymbolik & Verwandlung).',
      '',
      '### 2. Der Kerngedanke – einfach & klar für jeden erklärt',
      'Fasse die philosophische oder geistige Botschaft so warm, anschaulich und alltagsnah zusammen, dass man diesen Text jedem Freund oder Besucher vorlesen kann und er das Aha-Erlebnis sofort spürt.',
      '',
      '### 3. Geistesverwandte (Wer ähnlich gedacht hat)',
      'Nenne 2 bis 3 Denker, Philosophen, Dichter oder Forschungsrichtungen (z. B. Rudolf Steiner, Goethe, Platon, Heraklit, C.G. Jung, Phänomenologie oder moderne Neurowissenschaft – immer passend zum echten Bildinhalt!), die genau diesen Gedanken auf verwandte Weise beschrieben haben, und erkläre kurz die Parallele.',
    ].join('\n');
  }

  public async spiegleSkizze(req: SkizzenSpiegelAnfrage): Promise<string> {
    const prompt = this.baueSpiegelPrompt(req);
    const commaIdx = req.imageDataUrl.indexOf(',');
    const base64Data = commaIdx >= 0 ? req.imageDataUrl.slice(commaIdx + 1) : req.imageDataUrl;
    const mimeMatch = req.imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';

    try {
      const res = await fetch('/api/whiteboard/reflect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, mimeType, base64Data }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; reflection?: string };
        if (data?.ok && typeof data.reflection === 'string' && data.reflection.trim()) {
          return data.reflection.trim();
        }
      }
    } catch {}

    const localKey = (await Promise.resolve(getApiKey('gemini' as never)))?.trim();
    if (!localKey) {
      throw new Error(
        'Kein aktiver Gemini-Schlüssel gefunden. Bitte am Server (.env) oder unter Einstellungen → Modelle → Gemini hinterlegen.'
      );
    }

    const ai = new GoogleGenAI({ apiKey: localKey });
    const models = ['gemini-2.5-flash', 'gemini-3.1-flash-lite'];
    let lastErr = '';
    for (const model of models) {
      try {
        const resp = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data: base64Data } },
                { text: prompt },
              ],
            },
          ],
        });
        const text = (resp.text || '').trim();
        if (text) return text;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }
    throw new Error(lastErr || 'KI-Spiegelung konnte nicht erzeugt werden.');
  }

  public async exportiereDokumentationAlsMarkdown(params: {
    pageTitle: string;
    folderName: string;
    myThoughts: string;
    aiReflection: string;
  }): Promise<void> {
    const dateStr = new Date().toLocaleDateString('de-AT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const md = [
      `# ${params.pageTitle}`,
      `*Mappe: ${params.folderName} · Stand: ${dateStr}*`,
      '',
      '---',
      '',
      '## 📝 Eigene Gedanken',
      params.myThoughts.trim() || '*(Keine eigenen Notizen eingetragen)*',
      '',
      '---',
      '',
      '## 🔮 Philosophische Spiegelung & Erklärung',
      params.aiReflection.trim() || '*(Noch keine KI-Spiegelung erzeugt)*',
      '',
    ].join('\n');

    const safeName =
      params.pageTitle
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'gedankenblatt';

    await exportFileCrossPlatform(
      md,
      `${safeName}-dokumentation.md`,
      'text/markdown',
      'Dokumente'
    );
  }
}

export const philosophieSpiegelDienst = new PhilosophieSpiegelDienst();
