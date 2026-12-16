import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMonitorProbe } from '../src/workers/monitor-probe.js';
import { createMonitorWorker } from '../src/workers/monitor-worker.js';
import { createPublicLookup } from '../src/workers/public-lookup.js';

const demoUrl = 'http://127.0.0.1:4000/health';
const ids = ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012', '507f1f77bcf86cd799439013'];
const monitor = (id) => ({ _id: id, url: demoUrl, intervalSeconds: 60, timeoutMs: 25, failureThreshold: 3 });
const checkedAt = new Date('2026-12-15T10:00:00.000Z');
const success = { kind: 'result', success: true, statusCode: 200, errorType: null, responseTimeMs: 2, checkedAt };
const workers = [];
const probes = [];

afterEach(async () => {
  await Promise.all(workers.splice(0).map((worker) => worker.stop()));
  await Promise.all(probes.splice(0).map((probe) => probe.close()));
});

function setupWorker({ concurrency = 2 } = {}) {
  const store = {
    findDue: vi.fn().mockResolvedValue([]),
    findEnabled: vi.fn(async (id) => monitor(id)),
    findLatestCheck: vi.fn().mockResolvedValue(null),
    findLatestIncidentTransition: vi.fn().mockResolvedValue(null),
    saveCheck: vi.fn().mockResolvedValue(undefined),
    setNextCheck: vi.fn().mockResolvedValue(undefined),
  };
  const probe = { check: vi.fn().mockResolvedValue(success), close: vi.fn() };
  const logger = { error: vi.fn(), warn: vi.fn() };
  const worker = createMonitorWorker({ store, probe, logger, concurrency, pollMs: 10 });
  workers.push(worker);
  return { worker, store, probe, logger };
}

describe('monitor probe', () => {
  function setupProbe(fetchRequest, allowedMonitorUrls = [demoUrl]) {
    const probe = createMonitorProbe({ allowedMonitorUrls, fetchRequest });
    probes.push(probe);
    return (target = monitor(ids[0])) => probe.check(target, new AbortController().signal);
  }

  it.each([[200, null], [503, 'http_status'], [302, 'http_status']])(
    'measures HTTP %i without following redirects', async (statusCode, errorType) => {
      const fetchRequest = vi.fn().mockResolvedValue(new Response(null, { status: statusCode }));
      const check = setupProbe(fetchRequest);

      await expect(check()).resolves.toMatchObject({
        kind: 'result',
        statusCode,
        errorType,
        success: errorType === null,
        responseTimeMs: expect.any(Number),
      });
      expect(fetchRequest).toHaveBeenCalledOnce();
      expect(fetchRequest).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({
        method: 'GET', redirect: 'manual', signal: expect.any(AbortSignal),
      }));
    },
  );

  it('aborts a slow request and records a timeout', async () => {
    const check = setupProbe((_url, { signal }) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(new Response(null)), 1000);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(signal.reason);
      }, { once: true });
    }));

    await expect(check()).resolves.toMatchObject({ statusCode: null, errorType: 'timeout', success: false });
  });

  it.each([['PULSEOPS_DNS', 'dns'], ['ECONNREFUSED', 'network']])(
    'classifies %s as %s', async (code, errorType) => {
      const cause = Object.assign(new Error('Connection failed'), { code });
      const check = setupProbe(vi.fn().mockRejectedValue(new TypeError('fetch failed', { cause })));
      await expect(check()).resolves.toMatchObject({ statusCode: null, errorType, success: false });
    },
  );

  it('rejects an unapproved target before fetch', async () => {
    const fetchRequest = vi.fn();
    const check = setupProbe(fetchRequest, []);
    await expect(check()).resolves.toEqual({ kind: 'blocked' });
    expect(fetchRequest).not.toHaveBeenCalled();
  });

  it('rejects DNS replies containing a non-public address', () => {
    const resolve = vi.fn((_hostname, _options, callback) => callback(null, [
      { family: 4, address: '1.1.1.1' },
      { family: 6, address: '::ffff:127.0.0.1' },
    ]));
    const callback = vi.fn();
    createPublicLookup(resolve)('example.com', { all: true }, callback);
    expect(callback).toHaveBeenCalledWith(expect.objectContaining({ code: 'PULSEOPS_BLOCKED' }));
  });

  it('passes the validated addresses directly to the connector', () => {
    const addresses = [{ family: 4, address: '1.1.1.1' }, { family: 6, address: '2606:4700::1111' }];
    const resolve = vi.fn((_hostname, _options, callback) => callback(null, addresses));
    const callback = vi.fn();
    createPublicLookup(resolve)('example.com', { all: true }, callback);
    expect(resolve).toHaveBeenCalledExactlyOnceWith('example.com', { all: true }, expect.any(Function));
    expect(callback).toHaveBeenCalledExactlyOnceWith(null, addresses);
  });
});

describe('monitor scheduler', () => {
  it('shares the concurrency limit and per-monitor lock with manual checks', async () => {
    const { worker, store, probe } = setupWorker();
    const finishes = [];
    probe.check.mockImplementation(() => new Promise((resolve) => finishes.push(resolve)));
    store.findDue.mockResolvedValueOnce(ids.map((_id) => ({ _id })));

    worker.start();
    await vi.waitFor(() => expect(probe.check).toHaveBeenCalledTimes(2));
    await expect(worker.checkNow(ids[0].toUpperCase())).resolves.toBe('in-progress');
    await expect(worker.checkNow(ids[2])).resolves.toBe('at-capacity');
    for (const finish of finishes) finish(success);
    await vi.waitFor(() => expect(store.setNextCheck).toHaveBeenCalledTimes(2));
    probe.check.mockResolvedValue(success);
    await expect(worker.checkNow(ids[2])).resolves.toBe('checked');
  });

  it('does not check paused or missing monitors', async () => {
    const { worker, store, probe } = setupWorker();
    store.findEnabled.mockResolvedValue(null);
    await expect(worker.checkNow(ids[0])).resolves.toBe('skipped');
    expect(probe.check).not.toHaveBeenCalled();
    expect(store.setNextCheck).not.toHaveBeenCalled();
  });

  it('stores the measured outcome and advances the configured interval', async () => {
    const { worker, store, probe } = setupWorker();
    store.findLatestCheck.mockResolvedValue({ consecutiveFailures: 1, statusAfter: 'up' });
    probe.check.mockResolvedValue({ ...success, success: false, statusCode: 503, errorType: 'http_status' });

    await expect(worker.checkNow(ids[0])).resolves.toBe('checked');
    expect(store.saveCheck).toHaveBeenCalledWith(expect.objectContaining({
      monitorId: ids[0], consecutiveFailures: 2, statusAfter: 'DEGRADED', statusCode: 503,
    }));
    expect(store.setNextCheck).toHaveBeenCalledWith(monitor(ids[0]), new Date('2026-12-15T10:01:00.000Z'));
  });

  it('retries a failed recovery lookup without extending the failure streak or probing twice', async () => {
    const { worker, store, probe } = setupWorker();
    store.findLatestCheck.mockResolvedValue({ consecutiveFailures: 4, statusAfter: 'DOWN' });
    store.findLatestIncidentTransition.mockRejectedValueOnce(new Error('MongoDB unavailable'))
      .mockResolvedValueOnce({ _id: ids[1], transition: 'OPEN' });

    await expect(worker.checkNow(ids[0])).resolves.toBe('failed');
    expect(store.saveCheck).not.toHaveBeenCalled();
    worker.start();
    await vi.waitFor(() => expect(store.saveCheck).toHaveBeenCalledOnce());
    expect(probe.check).toHaveBeenCalledOnce();
    expect(store.saveCheck).toHaveBeenCalledWith(expect.objectContaining({
      statusAfter: 'UP', transition: 'RECOVER', incidentId: ids[1], consecutiveFailures: 0,
    }));
  });

  it.each(['saveCheck', 'setNextCheck'])('retries a failed %s without probing again', async (operation) => {
    const { worker, store, probe, logger } = setupWorker();
    store[operation].mockRejectedValueOnce(new Error('MongoDB unavailable'));

    await expect(worker.checkNow(ids[0])).resolves.toBe('failed');
    await expect(worker.checkNow(ids[0])).resolves.toBe('in-progress');
    worker.start();
    await vi.waitFor(() => expect(store[operation]).toHaveBeenCalledTimes(2));
    expect(probe.check).toHaveBeenCalledOnce();
    expect(logger.error).toHaveBeenCalledOnce();
    if (operation === 'saveCheck') {
      expect(store.saveCheck.mock.calls[0][0]._id).toEqual(store.saveCheck.mock.calls[1][0]._id);
    } else {
      expect(store.saveCheck).toHaveBeenCalledOnce();
    }
  });

  it('recovers from a database failure during polling', async () => {
    const { worker, store, logger } = setupWorker();
    store.findDue.mockRejectedValueOnce(new Error('MongoDB unavailable'));
    store.findDue.mockResolvedValueOnce([{ _id: ids[0] }]);

    worker.start();
    await vi.waitFor(() => expect(store.saveCheck).toHaveBeenCalledOnce());
    expect(logger.error).toHaveBeenCalledOnce();
  });

  it('aborts in-flight requests on shutdown without storing a target failure', async () => {
    const { worker, store, probe } = setupWorker();
    probe.check.mockImplementation((_monitor, signal) => new Promise((resolve) => {
      signal.addEventListener('abort', () => resolve({ kind: 'canceled' }), { once: true });
    }));

    const checking = worker.checkNow(ids[0]);
    await vi.waitFor(() => expect(probe.check).toHaveBeenCalledOnce());
    await worker.stop();
    await expect(checking).resolves.toBe('skipped');
    await expect(worker.checkNow(ids[1])).resolves.toBe('stopped');
    expect(store.saveCheck).not.toHaveBeenCalled();
    expect(probe.close).toHaveBeenCalledOnce();
  });
});
