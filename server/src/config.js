import { z } from 'zod';
import { isSupportedMonitorTarget } from './monitor-url.js';
import { monitorUrlSchema } from './validators/monitor.js';

const approvedUrlsSchema = z.array(monitorUrlSchema).refine(
  (urls) => urls.every((url) => isSupportedMonitorTarget(new URL(url))),
  'Use supported public URLs or the fixed local demo health paths.',
);

const approvedOriginsSchema = z.array(z.string().trim().refine((value) => {
  const url = URL.parse(value);
  return url && (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
}, 'Use an exact HTTP or HTTPS origin without a path.'));

function jsonArrayFromEnv(schema) {
  return z.string().transform((value, context) => {
    try {
      return JSON.parse(value);
    } catch {
      context.addIssue({ code: 'custom', message: 'Use a JSON array.' });
      return z.NEVER;
    }
  }).pipe(schema).default([]);
}

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: z.string().trim().regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/),
  MONITOR_ALLOWED_URLS: jsonArrayFromEnv(approvedUrlsSchema),
  CORS_ALLOWED_ORIGINS: jsonArrayFromEnv(approvedOriginsSchema),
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
    allowedOrigins: result.data.CORS_ALLOWED_ORIGINS,
    monitorConcurrency: result.data.MONITOR_CONCURRENCY,
    monitorPollMs: result.data.MONITOR_POLL_MS,
  };
}
