import { z } from 'zod';
import { monitorStates } from '../incident-state.js';
import { objectIdSchema, paginationSchema, queryBoolean } from './query.js';

export const monitorIncidentQuerySchema = paginationSchema.extend({
  status: z.string().trim().toUpperCase().pipe(z.enum(['OPEN', 'RESOLVED'])).optional(),
});

export const incidentQuerySchema = monitorIncidentQuerySchema.extend({
  monitorId: objectIdSchema.optional(),
});

export const healthCheckQuerySchema = paginationSchema.extend({
  success: queryBoolean.optional(),
  statusAfter: z.string().trim().toUpperCase().pipe(z.enum(monitorStates)).optional(),
});
