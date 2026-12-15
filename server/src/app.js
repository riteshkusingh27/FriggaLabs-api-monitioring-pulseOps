import express from 'express';

export function createApp({ isDatabaseReady }) {
  const app = express();

  app.disable('x-powered-by');

  app.get('/api/health', (_request, response) => {
    const ready = isDatabaseReady();
    response.set('Cache-Control', 'no-store');
    response.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable',
    });
  });

  app.use((_request, response) => {
    response.status(404).json({ error: 'Route not found' });
  });

  app.use((error, _request, response, next) => {
    console.error('Request failed:', error.name);
    if (response.headersSent) {
      return next(error);
    }
    response.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
