import { Agent } from 'undici';
import { getApprovedMonitorUrl } from '../monitor-url.js';
import { createPublicLookup } from './public-lookup.js';

export function createMonitorProbe({ allowedMonitorUrls, fetchRequest = globalThis.fetch }) {
  const approvedUrls = new Set(allowedMonitorUrls);
  const dispatcher = new Agent({
    connect: { lookup: createPublicLookup(), timeout: 0 },
    headersTimeout: 0,
    pipelining: 0,
  });

  return {
    async check(monitor, shutdown) {
      if (shutdown.aborted) return { kind: 'canceled' };
      const url = getApprovedMonitorUrl(monitor.url, approvedUrls);
      if (!url) return { kind: 'blocked' };

      const timeout = AbortSignal.timeout(monitor.timeoutMs);
      const signal = AbortSignal.any([shutdown, timeout]);
      const startedAt = performance.now();
      const result = (statusCode, errorType) => ({
        kind: 'result',
        statusCode,
        errorType,
        success: errorType === null,
        responseTimeMs: performance.now() - startedAt,
        checkedAt: new Date(),
      });

      try {
        const response = await fetchRequest(url, { method: 'GET', redirect: 'manual', signal, dispatcher });
        const outcome = result(response.status, response.ok ? null : 'http_status');
        if (response.body) void response.body.cancel().catch(() => {});
        return shutdown.aborted ? { kind: 'canceled' } : outcome;
      } catch (error) {
        if (shutdown.aborted) return { kind: 'canceled' };
        if (timeout.aborted) return result(null, 'timeout');

        const code = error.cause?.code;
        if (code === 'PULSEOPS_BLOCKED') return { kind: 'blocked' };
        return result(null, code === 'PULSEOPS_DNS' ? 'dns' : 'network');
      }
    },

    close: () => dispatcher.destroy(),
  };
}
