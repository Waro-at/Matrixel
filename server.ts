import os from 'node:os';
import { spawnSync } from 'node:child_process';
import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { PORT, SERVER_DIR } from './server/envAndAuth.ts';
import { registerDownloadBridgeRoutes } from './server/routes/downloadBridgeRoutes.ts';
import { registerHealthP2PAndAuthGuard } from './server/routes/healthAndP2PRoutes.ts';
import { registerVaultAndConfigRoutes } from './server/routes/vaultAndConfigRoutes.ts';
import { registerWorkbenchRoutes } from './server/routes/workbenchRoutes.ts';
import { registerEaselRoutes } from './server/routes/easelRoutes.ts';
import { registerExternalCloudRoutes } from './server/routes/externalCloudRoutes.ts';
import { registerGeminiChatRoute } from './server/routes/geminiChatRoute.ts';
import { registerGeminiUtilityRoutes } from './server/routes/geminiUtilityRoutes.ts';
import { registerLocalAndSystemRoutes } from './server/routes/localAndSystemRoutes.ts';
import { registerSpellcheckRoutes } from './server/routes/spellcheckRouten.ts';
import { registerCloudiaPowerRoutes } from './server/routes/cloudiaPowerRouten.ts';
import { registerTerminalRoutes } from './server/routes/terminalRoutes.ts';
import { registerWorkspaceFolderRoutes } from './server/routes/workspaceFolderRoutes.ts';
import { registerFileManagerRoutes } from './server/routes/fileManagerRoutes.ts';
import { registerSteckdosenAppRouten } from './server/routes/steckdosenAppRouten.ts';
import { registriereHeimSyncUndSkizzenRouten } from './server/routes/heimSyncRouten.ts';
import { registriereUeberGedaechtnisRouten } from './server/routes/ueberGedaechtnisRouten.ts';
import { registriereTerminalBrueckeRouten } from './server/routes/terminalBrueckeRouten.ts';
import { registriereOsSystemUndBenutzerRouten } from './server/routes/osSystemUndBenutzerRouten.ts';
import { registriereOsSpeicherRouten } from './server/routes/osSpeicherRouten.ts';
import { registriereOsModellKatalogRouten } from './server/routes/osModellKatalogRouten.ts';
import { registriereOsKiOrchesterRouten } from './server/routes/osKiOrchesterRouten.ts';
import { registriereOsHousekeepingRouten } from './server/routes/osHousekeepingRouten.ts';
import { registriereOsHardwareRouten } from './server/routes/osHardwareRouten.ts';
import { registriereOsLinuxWerkzeugeRouten } from './server/routes/osLinuxWerkzeugeRouten.ts';
import { registriereOsTrashUndMigrationRouten } from './server/routes/osTrashUndMigrationRouten.ts';


function baueLinuxCaptureEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (!env.DISPLAY) {
    try {
      const socks = fs.readdirSync("/tmp/.X11-unix").filter((n) => /^X\d+$/.test(n)).sort();
      if (socks.length > 0) {
        env.DISPLAY = ":" + socks[0].slice(1);
      }
    } catch {
      env.DISPLAY = ":0";
    }
  }
  if (!env.XAUTHORITY) {
    const homeXauth = path.join(os.homedir(), ".Xauthority");
    if (fs.existsSync(homeXauth)) {
      env.XAUTHORITY = homeXauth;
    }
  }
  return env;
}

async function createServer() {
  const app = express();

  registerDownloadBridgeRoutes(app);
  app.use(express.json({ limit: '250mb' }));
  app.get('/__matrixel_gpu_capture', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const electronCap = (globalThis as Record<string, unknown>).__matrixelCaptureElectronWindow;
      if (typeof electronCap === 'function') {
        const result = await (electronCap as () => Promise<Record<string, unknown>>)();
        if (result && result.ok && typeof result.dataUrl === 'string') {
          res.json(result);
          return;
        }
      }
      const scriptCandidates = [
        path.resolve(SERVER_DIR, 'scripts/capture-linux-viewport.py'),
        path.resolve(SERVER_DIR, '..', 'scripts/capture-linux-viewport.py'),
        path.resolve(process.cwd(), 'scripts/capture-linux-viewport.py'),
      ];
      const scriptPath = scriptCandidates.find((p) => fs.existsSync(p));
      if (scriptPath) {
        const payload = JSON.stringify(req.query || {});
        const proc = spawnSync('python3', [scriptPath], {
          env: baueLinuxCaptureEnv(),
          input: payload,
          encoding: 'utf-8',
          timeout: 5000,
          maxBuffer: 64 * 1024 * 1024,
        });
        const out = (proc.stdout || '').trim();
        if (out) {
          res.type('application/json').send(out);
          return;
        }
      }
      res.json({ ok: false, error: 'Native capture unavailable' });
    } catch (err: unknown) {
      res.json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  registriereOsSystemUndBenutzerRouten(app);
  registriereOsSpeicherRouten(app);
  registriereOsModellKatalogRouten(app);
  registriereOsKiOrchesterRouten(app);
  registriereOsHousekeepingRouten(app);
  registriereOsHardwareRouten(app);
  registriereOsLinuxWerkzeugeRouten(app);
  registriereOsTrashUndMigrationRouten(app);
  registerHealthP2PAndAuthGuard(app);
  registerVaultAndConfigRoutes(app);
  registerWorkbenchRoutes(app);
  registerEaselRoutes(app);
  registerExternalCloudRoutes(app);
  registerGeminiChatRoute(app);
  registerGeminiUtilityRoutes(app);
  registerLocalAndSystemRoutes(app);
  registerSpellcheckRoutes(app);
  registerCloudiaPowerRoutes(app);
  registerTerminalRoutes(app);
  registerWorkspaceFolderRoutes(app);
  registerFileManagerRoutes(app);
  registerSteckdosenAppRouten(app);
  registriereHeimSyncUndSkizzenRouten(app);
  registriereUeberGedaechtnisRouten(app);
  registriereTerminalBrueckeRouten(app);

  const httpServer = http.createServer(app);

  const isElectronOrAppImage =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.APPIMAGE) ||
    Boolean((process.versions as Record<string, unknown> | undefined)?.electron) ||
    SERVER_DIR.includes('/tmp/.mount_') ||
    (typeof __dirname !== 'undefined' && __dirname.includes('dist-server'));

  if (!isElectronOrAppImage) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distCandidates = [
      path.resolve(SERVER_DIR, 'dist'),
      path.resolve(SERVER_DIR, '..', 'dist'),
      path.resolve(process.cwd(), 'dist'),
    ];
    const distPath =
      distCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ??
      distCandidates[0];
    app.use(express.static(distPath));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/') || req.path.startsWith('/__matrixel_')) {
        next();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.requestTimeout = 0;
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 70_000;

  const resolveListenHost = (): string => {
    try {

      const cfgFile = path.join(os.homedir(), '.local', 'share', 'matrixel', 'system', 'os-settings.json');
      if (fs.existsSync(cfgFile)) {
        const raw = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
        if (raw?.['network.listenMode'] === 'dual' || raw?.network?.listenMode === 'dual') {
          return '::';
        }
      }
    } catch { /* fallback IPv4 */ }
    return process.env.MATRIXEL_LISTEN_HOST || '0.0.0.0';
  };
  const listenHost = resolveListenHost();
  httpServer.listen(PORT, listenHost, () => {
    console.log(`Matrixel server running on http://${listenHost}:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Matrixel server:', err);
  process.exit(1);
});
