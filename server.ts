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

async function createServer() {
  const app = express();

  registerDownloadBridgeRoutes(app);
  app.use(express.json({ limit: '250mb' }));
  registerHealthP2PAndAuthGuard(app);
  registerVaultAndConfigRoutes(app);
  registerWorkbenchRoutes(app);
  registerEaselRoutes(app);
  registerExternalCloudRoutes(app);
  registerGeminiChatRoute(app);
  registerGeminiUtilityRoutes(app);
  registerLocalAndSystemRoutes(app);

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
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/')) {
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Matrixel server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Matrixel server:', err);
  process.exit(1);
});
