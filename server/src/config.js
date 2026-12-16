import { z } from 'zod';
import { isSupportedMonitorTarget } from './monitor-url.js';
import { monitorUrlSchema } from './validators/monitor.js';

const approvedUrlsSchema = z.array(monitorUrlSchema).refine(
  (urls) => urls.every((url) => isSupportedMonitorTarget(new URL(url))),
  'Use supported public endpoints or the fixed local demo endpoint.',
);

const approvedUrlsFromEnv = z.string().transform((value, context) => {
  try {
    return JSON.parse(value);
  } catch {
    context.addIssue({ code: 'custom', message: 'Use a JSON array of approved URLs.' });
    return z.NEVER;
  }
}).pipe(approvedUrlsSchema).default([]);

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: z.string().trim().regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/),
  MONITOR_ALLOWED_URLS: approvedUrlsFromEnv,
  MONITOR_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),
  MONITOR_POLL_MS: z.coerce.number().int().min(100).max(60_000).default(1000),
});

export function loadConfig(environment = process.env) {
  const result = environmentSchema.safeParse(environment);

  if (!result.success) {
    const fields = new Set(result.error.issues.map(({ path }) => path[0]));
    throw new Error(`Missing or invalid environment variables: ${[...fields].join(', ')}`);
  }

  return {
    port: result.data.PORT,
    mongodbUri: result.data.MONGODB_URI,
    allowedMonitorUrls: result.data.MONITOR_ALLOWED_URLS,
    monitorConcurrency: result.data.MONITOR_CONCURRENCY,
    monitorPollMs: result.data.MONITOR_POLL_MS,
  };
}
