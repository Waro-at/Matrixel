import type { Express, Request, Response } from 'express';
import { defaultOsKiOrchesterService } from '../orchester/OsKiOrchesterService.ts';
import { defaultOsKiStimmbuchDateiDienst } from '../orchester/OsKiStimmbuchDateiDienst.ts';

export function registriereOsKiOrchesterRouten(app: Express): void {
  app.get('/api/os/orchester/ollama-inventory', async (req: Request, res: Response) => {
    const baseUrl = defaultOsKiOrchesterService.leseBasisUrlAusRequest(req);
    const inv = await defaultOsKiOrchesterService.leseOllamaInventar(baseUrl);
    res.json({ ok: true, ...inv });
  });

  app.post('/api/os/orchester/delegate', async (req: Request, res: Response) => {
    const baseUrl = defaultOsKiOrchesterService.leseBasisUrlAusRequest(req);
    const erg = await defaultOsKiOrchesterService.fuehreMusikerAuftragAus({
      baseUrl,
      role: typeof req.body?.role === 'string' ? req.body.role : undefined,
      model: typeof req.body?.model === 'string' ? req.body.model : undefined,
      scoreSheet: String(req.body?.scoreSheet || ''),
      inputText: typeof req.body?.inputText === 'string' ? req.body.inputText : undefined,
      maxTokens: typeof req.body?.maxTokens === 'number' ? req.body.maxTokens : undefined,
    });
    res.json(erg);
  });

  app.post('/api/os/orchester/soundcheck', async (req: Request, res: Response) => {
    const baseUrl = defaultOsKiOrchesterService.leseBasisUrlAusRequest(req);
    const model = String(req.body?.model || '');
    const prompt = String(req.body?.prompt || '');
    const erg = await defaultOsKiOrchesterService.fuehreKlangprobeAus({ baseUrl, model, prompt });
    res.json(erg);
  });

  app.post('/api/os/orchester/pull', (req: Request, res: Response) => {
    const baseUrl = defaultOsKiOrchesterService.leseBasisUrlAusRequest(req);
    const model = String(req.body?.model || '');
    const status = defaultOsKiOrchesterService.starteModellDownload({ baseUrl, model });
    res.json({ ok: !status.fehler, status });
  });

  app.get('/api/os/orchester/pull-status', (_req: Request, res: Response) => {
    res.json({ ok: true, status: defaultOsKiOrchesterService.gibPullStatus() });
  });

  app.get('/api/os/orchester/stimmbuch', (_req: Request, res: Response) => {
    res.json(defaultOsKiStimmbuchDateiDienst.gibStatus());
  });

  app.put('/api/os/orchester/stimmbuch', (req: Request, res: Response) => {
    const naechsteDaten = req.body?.daten ?? req.body;
    res.json(defaultOsKiStimmbuchDateiDienst.speichereStimmbuch(naechsteDaten));
  });

  app.post('/api/os/orchester/stimmbuch/reset', (_req: Request, res: Response) => {
    res.json(defaultOsKiStimmbuchDateiDienst.setzeAufWerksvorlageZurueck());
  });
}
