import express from 'express';
import cors from 'cors';
import { prisma } from './db.js';
import { IntegrationError } from './integrations/errors.js';
import dataRoutes from './routes/data.js';
import aiRoutes from './routes/ai.js';
import integrationRoutes from './routes/integrations.js';
import alertRoutes from './routes/alerts.js';
import slackRoutes from './routes/slack.js';

export function createApp() {
  const app = express();
  app.use(cors());
  // CSV imports send every parsed row, so allow bigger bodies than the 100kb default.
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, database: 'up' });
    } catch {
      res.status(503).json({ ok: false, database: 'down' });
    }
  });

  app.use('/api', dataRoutes);
  app.use('/api', aiRoutes);
  app.use('/api', integrationRoutes);
  app.use('/api', alertRoutes);
  app.use('/api', slackRoutes);

  app.use('/api', (req, res) => {
    res.status(404).json({ error: `No such endpoint: ${req.method} ${req.originalUrl}` });
  });

  // Express 5 forwards rejected promises from async handlers here.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    // Integration/notification errors carry a user-facing message and a stable
    // code even when they're 5xx (e.g. "Linear is having problems right now").
    if (err instanceof IntegrationError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: "The request body isn't valid JSON." });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Upload is too large. Split the CSV into smaller files.' });
    }
    if (err.status && err.status < 500) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error(err);
    const dbDown = /ECONNREFUSED|ENOTFOUND|P1001|DatabaseNotReachable|Can't reach database/i.test(
      `${err.code} ${err.cause?.code} ${err.cause?.kind} ${err.message}`
    );
    res.status(dbDown ? 503 : 500).json({
      error: dbDown
        ? 'The database is unreachable. Check DATABASE_URL and that Postgres is running.'
        : 'Something went wrong on the server.',
    });
  });

  return app;
}
