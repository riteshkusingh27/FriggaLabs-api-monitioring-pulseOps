import express from 'express';

const modes = new Set(['healthy', 'unavailable', 'slow']);

export function createDemoApp({ slowResponseMs = 8000, allowModeChanges = false } = {}) {
  const app = express();
  let mode = 'healthy';

  app.disable('x-powered-by');
  if (allowModeChanges) {
    app.get('/mode', (_request, response) => response.json({ mode }));
    app.post('/mode', express.json({ limit: '1kb' }), (request, response) => {
      const origin = request.get('Origin');
      if (origin !== undefined) {
        const browserUrl = URL.parse(origin);
        if (!browserUrl || browserUrl.origin !== origin || !['http:', 'https:'].includes(browserUrl.protocol)
          || !['127.0.0.1', 'localhost'].includes(browserUrl.hostname)) {
          return response.status(403).json({ error: 'Demo controls require a local browser origin.' });
        }
      }
      if (!modes.has(request.body?.mode)) {
        return response.status(400).json({ error: 'Choose healthy, unavailable, or slow.' });
      }
      mode = request.body.mode;
      response.json({ mode });
    });
  }

  app.get(/^\/health(?:\/(?:0[1-9]|[1-4]\d))?$/, (_request, response) => {
    if (mode === 'unavailable') {
      return response.status(503).json({ status: 'unavailable' });
    }
    if (mode === 'slow') {
      const timer = setTimeout(() => response.json({ status: 'ok' }), slowResponseMs);
      response.once('close', () => clearTimeout(timer));
      return;
    }
    response.json({ status: 'ok' });
  });

  return app;
}
