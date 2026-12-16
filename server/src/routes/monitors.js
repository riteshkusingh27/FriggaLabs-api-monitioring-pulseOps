import { json, Router } from 'express';
import { monitorMetrics } from '../controllers/analytics.js';
import { getMonitorChecks, getMonitorIncidents } from '../controllers/incidents.js';
import { createMonitorController } from '../controllers/monitors.js';
import { createMonitorService } from '../services/monitors.js';
import { parseObjectIdParam } from '../validators/query.js';

export function createMonitorRouter(allowedUrls, checkNow) {
  const router = Router();
  const controller = createMonitorController(createMonitorService(allowedUrls), checkNow);
  const parseJson = json({ limit: '16kb' });

  router.param('id', parseObjectIdParam);

  router.route('/')
    .get(controller.list)
    .post(parseJson, controller.create);
  router.route('/:id')
    .get(controller.get)
    .patch(parseJson, controller.update)
    .delete(controller.remove);
  router.patch('/:id/status', parseJson, controller.setStatus);
  router.get('/:id/checks', getMonitorChecks);
  router.get('/:id/incidents', getMonitorIncidents);
  router.get('/:id/metrics', monitorMetrics);
  router.post('/:id/check', controller.check);

  return router;
}
