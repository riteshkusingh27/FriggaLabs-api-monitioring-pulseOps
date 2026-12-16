import { z } from 'zod';
import { getDashboard, getMonitorMetrics } from '../services/analytics.js';

const analyticsQuery = z.strictObject({ range: z.enum(['24h', '7d', '30d']).default('24h') });

export async function dashboard(request, response) {
  const { range } = analyticsQuery.parse(request.query);
  response.json({ data: await getDashboard(range) });
}

export async function monitorMetrics(request, response) {
  const { range } = analyticsQuery.parse(request.query);
  response.json({ data: await getMonitorMetrics(request.params.id, range) });
}
