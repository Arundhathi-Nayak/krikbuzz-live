import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { createAuthMiddleware } from './auth/middleware.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { errorHandler } from './middleware/errors.js';

export function createApp({ config, repo, pubsub, simulator }) {
  const app = express();
  const auth = createAuthMiddleware(config, repo);

  app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createHealthRouter());
  app.use('/api', createAuthRouter({ config, repo, auth }));
  app.use('/api', createMatchesRouter({ config, repo, auth, pubsub, simulator }));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));

  // Serve built React PWA in production (single-service Render deploy)
  if (fs.existsSync(config.clientDistDir)) {
    app.use(express.static(config.clientDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}