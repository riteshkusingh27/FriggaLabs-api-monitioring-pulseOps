import express from 'express';
import { dashboard } from './controllers/analytics.js';
import { browserOrigins } from './middleware/browser-origins.js';
import { handleError, routeNotFound } from './middleware/errors.js';
import { incidentRouter } from './routes/incidents.js';
import { createMonitorRouter } from './routes/monitors.js';

export function createApp({ isDatabaseReady, allowedMonitorUrls = [], checkNow, allowedOrigins = [], port = 3000 }) {
  const app = express();

  app.disable('x-powered-by');
  app.use('/api', browserOrigins({ allowedOrigins, port }));

  app.get('/api/health', (_request, response) => {
    const ready = isDatabaseReady();
    response.set('Cache-Control', 'no-store');
    response.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable',
    });
  });

  app.get('/api/dashboard', dashboard);
  app.use('/api/monitors', createMonitorRouter(allowedMonitorUrls, checkNow));
  app.use('/api/incidents', incidentRouter);
  app.use(routeNotFound);
  app.use(handleError);

  return app;
}
