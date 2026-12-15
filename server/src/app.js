import express from 'express';
import { handleError, routeNotFound } from './middleware/errors.js';
import { createMonitorRouter } from './routes/monitors.js';

export function createApp({ isDatabaseReady, allowedMonitorUrls = [] }) {
  const app = express();

  app.disable('x-powered-by');

  app.get('/api/health', (_request, response) => {
    const ready = isDatabaseReady();
    response.set('Cache-Control', 'no-store');
    response.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable',
    });
  });

  app.use('/api/monitors', createMonitorRouter(allowedMonitorUrls));
  app.use(routeNotFound);
  app.use(handleError);

  return app;
}
