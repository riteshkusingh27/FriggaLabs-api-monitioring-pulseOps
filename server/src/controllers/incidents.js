import { getIncident, listIncidents, listMonitorChecks, listMonitorIncidents } from '../services/incident-history.js';
import { healthCheckQuerySchema, incidentQuerySchema, monitorIncidentQuerySchema } from '../validators/incident.js';

export async function getIncidentDetail(request, response) {
  response.json({ data: await getIncident(request.params.id) });
}

export async function getIncidents(request, response) {
  response.json(await listIncidents(incidentQuerySchema.parse(request.query)));
}

export async function getMonitorIncidents(request, response) {
  const query = monitorIncidentQuerySchema.parse(request.query);
  response.json(await listMonitorIncidents(request.params.id, query));
}

export async function getMonitorChecks(request, response) {
  const query = healthCheckQuerySchema.parse(request.query);
  response.json(await listMonitorChecks(request.params.id, query));
}
