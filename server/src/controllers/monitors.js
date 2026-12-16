import { HttpError } from '../middleware/errors.js';
import {
  createMonitorSchema,
  listMonitorsSchema,
  monitorStatusSchema,
  updateMonitorSchema,
} from '../validators/monitor.js';

export function createMonitorController(service, checkNow) {
  return {
    async create(request, response) {
      const monitor = await service.create(createMonitorSchema.parse(request.body));
      response.location(`/api/monitors/${monitor._id}`).status(201).json({ data: monitor });
    },

    async list(request, response) {
      response.json(await service.list(listMonitorsSchema.parse(request.query)));
    },

    async get(request, response) {
      response.json({ data: await service.get(request.params.id) });
    },

    async update(request, response) {
      const configuration = updateMonitorSchema.parse(request.body);
      response.json({ data: await service.update(request.params.id, configuration) });
    },

    async setStatus(request, response) {
      const { enabled } = monitorStatusSchema.parse(request.body);
      response.json({ data: await service.setStatus(request.params.id, enabled) });
    },

    async remove(request, response) {
      await service.remove(request.params.id);
      response.status(204).end();
    },

    async check(request, response) {
      const monitor = await service.get(request.params.id);
      if (!monitor.enabled) throw new HttpError(409, 'Resume the monitor before running a check');
      if (!checkNow) throw new HttpError(503, 'The monitoring worker is unavailable');

      const result = await checkNow(request.params.id);
      if (result === 'checked') return response.json({ data: { status: 'checked' } });
      if (result === 'blocked') throw new HttpError(403, 'Monitoring URL is not approved or resolves to a restricted destination');
      if (result === 'in-progress') throw new HttpError(409, 'A check is already running for this monitor');
      if (result === 'at-capacity') throw new HttpError(429, 'The monitoring worker is busy. Try again shortly.');
      if (result === 'skipped') throw new HttpError(409, 'The monitor changed before the check completed');
      throw new HttpError(503, 'The monitoring worker could not complete the check');
    },
  };
}
