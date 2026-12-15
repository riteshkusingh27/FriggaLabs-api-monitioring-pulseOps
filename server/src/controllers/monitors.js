import {
  createMonitorSchema,
  listMonitorsSchema,
  monitorStatusSchema,
  updateMonitorSchema,
} from '../validators/monitor.js';

export function createMonitorController(service) {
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
  };
}
