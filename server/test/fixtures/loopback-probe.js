import { createMonitorProbe } from '../../src/workers/monitor-probe.js';

export function createLoopbackProbe(server, allowedMonitorUrls) {
  const origin = 'http://127.0.0.1:' + server.address().port;
  return createMonitorProbe({
    allowedMonitorUrls,
    fetchRequest: (url, options) => fetch(new URL(url.pathname + url.search, origin), options),
  });
}
