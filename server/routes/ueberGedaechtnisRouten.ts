import { werkzeugKatalogEngine } from '../memory/WerkzeugKatalogEngine.ts';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import {
  hausBibliothekarEngine,
  type BibliothekarQuellTyp,
} from '../memory/HausBibliothekarEngine.ts';
import {
  ueberGedaechtnisDatenbank,
  type WissensKarte,
} from '../memory/UeberGedaechtnisDatenbank.ts';

export function registriereUeberGedaechtnisRouten(app: Express): void {
  app.use('/api/memory-db', (_req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, apikey, X-Matrixel-Session, X-Requested-With');
    if (_req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/memory-db/repo-search', (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const onlyMonoliths = req.query.monoliths === 'true';
    const onlyNonOop = req.query.nonOop === 'true';
    const tresorDir = process.env.MATRIXEL_TRESOR_DIR || path.join(os.homedir(), 'Matrixel-Tresor');
    const idxPath = path.join(tresorDir, 'repo-architektur-index.json');
    if (!fs.existsSync(idxPath)) {
      res.status(404).json({ ok: false, error: 'Repo-Index noch nicht gebaut.' });
      return;
    }
    const raw = JSON.parse(fs.readFileSync(idxPath, 'utf8')) as {
      files: Array<{
        path: string;
        lines: number;
        isOop: boolean;
        overLimit: boolean;
        classes: string[];
        exports: string[];
        routes: string[];
      }>;
    };
    const matches = raw.files
      .filter((f) => {
        if (onlyMonoliths && !f.overLimit) return false;
        if (onlyNonOop && f.isOop) return false;
        if (!q) return true;
        return (
          f.path.toLowerCase().includes(q) ||
          f.classes.some((c) => c.toLowerCase().includes(q)) ||
          f.exports.some((e) => e.toLowerCase().includes(q)) ||
          f.routes.some((r) => r.toLowerCase().includes(q))
        );
      })
      .slice(0, 40);
    res.json({ ok: true, count: matches.length, matches });
  });

  app.get('/api/memory-db/bibliothekar', (req: Request, res: Response) => {
    const suchbegriff = String(req.query.q || '').trim();
    const quelle = String(req.query.scope || 'all').trim() as BibliothekarQuellTyp | 'all';
    const limit = Number(req.query.limit) || 90;
    const uebersicht = hausBibliothekarEngine.baueHausIndex({
      suchbegriff,
      quelle,
      istKiAnfrage: false,
      limit,
    });
    res.json({ ok: true, ...uebersicht });
  });

  app.post('/api/memory-db/lookup', (req: Request, res: Response) => {
    const body = (req.body || {}) as { query?: string; scope?: string; limit?: number };
    const ergebnis = hausBibliothekarEngine.beantworteKiWissensAbfrage({
      query: body.query,
      scope: body.scope,
      limit: body.limit,
    });
    res.json(ergebnis);
  });

  app.post('/api/memory-db/deduplicate', (_req: Request, res: Response) => {
    const karten = ueberGedaechtnisDatenbank.ladeKarten();
    res.json({ ok: true, count: karten.length, cards: karten });
  });

  app.get('/api/memory-db/tools', (_req: Request, res: Response) => {
    const tools = werkzeugKatalogEngine.holeAlleWerkzeugAkten().map((t) => ({
      id: t.id,
      titel: t.titel,
      beschreibung: t.beschreibung,
      gesamtDateien: t.gesamtDateien,
      oopDateien: t.oopDateien,
      monolithen: t.monolithen,
      kiWartungsNotizen: t.kiWartungsNotizen,
    }));
    res.json({ ok: true, tools });
  });

  app.get('/api/memory-db/tools/:id', (req: Request, res: Response) => {
    const akte = werkzeugKatalogEngine
      .holeAlleWerkzeugAkten()
      .find((t) => t.id === req.params.id);
    if (!akte) {
      res.status(404).json({ ok: false, error: 'Werkzeug-Akte nicht gefunden.' });
      return;
    }
    res.json({ ok: true, tool: akte });
  });

  app.post('/api/memory-db/tools/:id/note', (req: Request, res: Response) => {
    const note = String(req.body?.note || '').trim();
    if (!note) {
      res.status(400).json({ ok: false, error: 'note fehlt.' });
      return;
    }
    const notes = werkzeugKatalogEngine.speichereWartungsNotiz(String(req.params.id), note);
    res.json({ ok: true, notes });
  });

  app.get('/api/memory-db', (_req: Request, res: Response) => {
    const cards = ueberGedaechtnisDatenbank.ladeKarten();
    const moduleReadmes = ueberGedaechtnisDatenbank.scanneModulReadmes();
    const promptIndex = ueberGedaechtnisDatenbank.baueKompaktenPromptIndex();
    res.json({ ok: true, cards, moduleReadmes, promptIndex, updatedAt: Date.now() });
  });

  app.get('/api/memory-db/readme', (req: Request, res: Response) => {
    const rel = String(req.query.path || '').trim();
    if (!rel || rel.includes('..') || !rel.endsWith('README.md')) {
      res.status(400).json({ ok: false, error: 'Ungültiger README-Pfad.' });
      return;
    }
    const full = path.resolve(process.cwd(), rel);
    if (!full.startsWith(process.cwd()) || !fs.existsSync(full)) {
      res.status(404).json({ ok: false, error: 'README nicht gefunden.' });
      return;
    }
    res.json({ ok: true, path: rel, content: fs.readFileSync(full, 'utf8') });
  });

  app.post('/api/memory-db/card', (req: Request, res: Response) => {
    const body = (req.body || {}) as Partial<WissensKarte> & {
      id?: string;
      titel?: string;
      allowLockedEdit?: boolean;
    };
    if (!body.id || !body.titel) {
      res.status(400).json({ ok: false, error: 'id und titel erforderlich.' });
      return;
    }
    const result = ueberGedaechtnisDatenbank.karteSpeichern(
      { ...body, id: body.id, titel: body.titel },
      Boolean(body.allowLockedEdit)
    );
    res.status(result.ok ? 200 : 423).json(result);
  });

  app.delete('/api/memory-db/card/:id', (req: Request, res: Response) => {
    const allow = req.query.allowLocked === 'true';
    const result = ueberGedaechtnisDatenbank.karteLoeschen(String(req.params.id || ''), allow);
    res.status(result.ok ? 200 : 423).json(result);
  });

  app.post('/api/memory-db/sync', (req: Request, res: Response) => {
    const incoming = Array.isArray(req.body?.cards) ? (req.body.cards as WissensKarte[]) : [];
    const merged = ueberGedaechtnisDatenbank.mischeSyncKarten(incoming);
    res.json({
      ok: true,
      cards: merged,
      promptIndex: ueberGedaechtnisDatenbank.baueKompaktenPromptIndex(),
    });
  });
}
