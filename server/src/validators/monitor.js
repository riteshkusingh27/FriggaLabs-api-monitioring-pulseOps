import { z } from 'zod';
import { monitorLimits } from '../models/monitor.js';
import { parseMonitorUrl } from '../monitor-url.js';

export const monitorUrlSchema = z.string().trim().max(monitorLimits.urlLength).transform((value, context) => {
  const url = parseMonitorUrl(value);
  if (!url || url.href.length > monitorLimits.urlLength) {
    context.addIssue({
      code: 'custom',
      message: 'Use an absolute HTTP or HTTPS URL without credentials or a fragment.',
    });
    return z.NEVER;
  }
  return url.href;
});

const monitorConfigurationSchema = z.strictObject({
  name: z.string().trim().min(1).max(monitorLimits.nameLength),
  url: monitorUrlSchema,
  description: z.string().trim().max(monitorLimits.descriptionLength).optional(),
  intervalSeconds: z.int().min(1).max(monitorLimits.intervalSeconds).optional(),
  timeoutMs: z.int().min(1).max(monitorLimits.timeoutMs).optional(),
  failureThreshold: z.int().min(1).optional(),
});

export const monitorIdSchema = z.strictObject({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Use a valid MongoDB ObjectId.'),
});

export const createMonitorSchema = monitorConfigurationSchema.extend({ enabled: z.boolean().optional() });
export const updateMonitorSchema = monitorConfigurationSchema.partial()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one configuration field.');
export const monitorStatusSchema = z.strictObject({ enabled: z.boolean() });

const MAX_PAGE_SIZE = 100;
const queryInteger = (max) => z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(max));

export const listMonitorsSchema = z.strictObject({
  page: queryInteger(Math.floor(Number.MAX_SAFE_INTEGER / MAX_PAGE_SIZE)).default(1),
  limit: queryInteger(MAX_PAGE_SIZE).default(20),
  enabled: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
});
