import { Types } from 'mongoose';
import { transitionMonitor } from '../incident-state.js';
import { monitorCheckStore } from '../services/monitor-check-store.js';
import { createMonitorProbe } from './monitor-probe.js';

function nextCheckFrom(checkedAt, intervalSeconds) {
  return new Date(checkedAt.getTime() + intervalSeconds * 1000);
}

export function createMonitorWorker({
  allowedMonitorUrls = [],
  concurrency = 5,
  pollMs = 1000,
  store = monitorCheckStore,
  probe = createMonitorProbe({ allowedMonitorUrls }),
  logger = console,
} = {}) {
  const shutdown = new AbortController();
  const jobs = new Map();
  let timer;
  let polling;
  let stopping;

  async function perform(job, dueOnly) {
    try {
      if (!job.completion) {
        const monitor = await store.findEnabled(job.id);
        if (!monitor || shutdown.signal.aborted || (dueOnly && monitor.nextCheckAt > new Date())) return 'skipped';

        const latest = await store.findLatestCheck(job.id);
        if (shutdown.signal.aborted) return 'skipped';

        // Recover scheduling if a previous process wrote history and exited before advancing the schedule.
        if (dueOnly && latest && (!monitor.nextCheckAt || latest.checkedAt >= monitor.nextCheckAt)) {
          const nextCheckAt = nextCheckFrom(latest.checkedAt, monitor.intervalSeconds);
          if (nextCheckAt > new Date()) {
            job.completion = { monitor, nextCheckAt, kind: 'rescheduled' };
          }
        }

        if (!job.completion) {
          const outcome = await probe.check(monitor, shutdown.signal);
          if (outcome.kind === 'canceled' || shutdown.signal.aborted) return 'skipped';

          const finishedAt = outcome.checkedAt ?? new Date();
          // Keep per-monitor history ordered even if the wall clock stalls or moves back.
          const checkedAt = outcome.kind === 'result' && latest?.checkedAt >= finishedAt
            ? new Date(latest.checkedAt.getTime() + 1)
            : finishedAt;
          const nextCheckAt = nextCheckFrom(checkedAt, monitor.intervalSeconds);
          job.completion = { monitor, nextCheckAt, kind: outcome.kind };
          if (outcome.kind === 'result') {
            const { kind: _kind, ...measurement } = outcome;
            job.completion.record = {
              ...measurement,
              checkedAt,
              _id: new Types.ObjectId(),
              monitorId: monitor._id,
              ...transitionMonitor(latest, outcome.success, monitor.failureThreshold),
            };
          } else {
            logger.warn('Monitoring target blocked for monitor', job.id);
          }
        }
      }

      const { monitor, nextCheckAt, kind, record } = job.completion;
      if (record) {
        if (record.transition === 'RECOVER' && !record.incidentId) {
          const latestTransition = await store.findLatestIncidentTransition(monitor._id);
          if (latestTransition?.transition === 'OPEN') {
            record.incidentId = latestTransition._id;
          } else {
            logger.warn('Recovery has no open incident for monitor', job.id);
            record.transition = 'NONE';
          }
        }
        await store.saveCheck(record);
        delete job.completion.record;
      }
      await store.setNextCheck(monitor, nextCheckAt);
      job.completion = undefined;
      return kind === 'result' ? 'checked' : kind;
    } catch (error) {
      logger.error('Monitoring job failed for monitor', job.id, error.name);
      return 'failed';
    } finally {
      job.promise = undefined;
      if (!job.completion) jobs.delete(job.id);
    }
  }

  function begin(job, dueOnly) {
    job.promise = Promise.resolve().then(() => perform(job, dueOnly));
    return job.promise;
  }

  function requestCheck(monitorId, dueOnly) {
    if (shutdown.signal.aborted) return Promise.resolve('stopped');
    const id = String(monitorId).toLowerCase();
    if (!/^[a-f\d]{24}$/.test(id)) return Promise.resolve('invalid-id');
    if (jobs.has(id)) return Promise.resolve('in-progress');
    if (jobs.size >= concurrency) return Promise.resolve('at-capacity');

    const job = { id };
    jobs.set(id, job);
    return begin(job, dueOnly);
  }

  function poll() {
    if (polling || shutdown.signal.aborted) return;

    polling = Promise.resolve().then(async () => {
      if (shutdown.signal.aborted) return;
      for (const job of jobs.values()) {
        if (!job.promise) void begin(job, true);
      }
      if (jobs.size >= concurrency) return;

      const due = await store.findDue(new Date(), [...jobs.keys()], concurrency - jobs.size);
      for (const monitor of due) void requestCheck(monitor._id, true);
    }).catch((error) => {
      logger.error('Monitoring scheduler poll failed', error.name);
    }).finally(() => {
      polling = undefined;
    });
  }

  return {
    start() {
      if (timer || shutdown.signal.aborted) return;
      timer = setInterval(poll, pollMs);
      poll();
    },

    checkNow: (id) => requestCheck(id, false),

    stop() {
      if (!stopping) {
        clearInterval(timer);
        shutdown.abort();
        stopping = (async () => {
          await polling;
          await Promise.all([...jobs.values()].map(({ promise }) => promise));
          await probe.close();
          jobs.clear();
        })();
      }
      return stopping;
    },
  };
}
