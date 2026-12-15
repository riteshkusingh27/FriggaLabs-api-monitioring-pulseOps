import { json, Router } from 'express';
import { createMonitorController } from '../controllers/monitors.js';
import { createMonitorService } from '../services/monitors.js';
import { monitorIdSchema } from '../validators/monitor.js';

export function createMonitorRouter(allowedUrls) {
  const router = Router();
  const controller = createMonitorController(createMonitorService(allowedUrls));
  const parseJson = json({ limit: '16kb' });

  router.param('id', (_request, _response, next, id) => {
    monitorIdSchema.parse({ id });
    next();
  });

  router.route('/')
    .get(controller.list)
    .post(parseJson, controller.create);
  router.route('/:id')
    .get(controller.get)
    .patch(parseJson, controller.update)
    .delete(controller.remove);
  router.patch('/:id/status', parseJson, controller.setStatus);

  return router;
}
