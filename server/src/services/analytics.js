import { Types } from 'mongoose';
import { getMonitorState } from '../incident-state.js';
import { HealthCheck } from '../models/health-check.js';
import { requireMonitorHistory, summarizeIncidents } from './incident-history.js';
import { getMonitorSnapshots } from './monitor-snapshots.js';

const hour = 3600_000;
const day = 24 * hour;
const rangeLengths = { '24h': day, '7d': 7 * day, '30d': 30 * day };

const totals = {
  checks: { $sum: 1 },
  successfulChecks: { $sum: { $cond: ['$success', 1, 0] } },
  averageLatencyMs: { $avg: { $cond: ['$success', '$responseTimeMs', null] } },
};
const emptyTotals = { checks: 0, successfulChecks: 0, averageLatencyMs: null };

function withUptime({ checks, successfulChecks, averageLatencyMs }) {
  return {
    checks,
    successfulChecks,
    averageLatencyMs,
    uptimePercent: checks ? (successfulChecks / checks) * 100 : null,
  };
}

async function summarizeChecks(match, range) {
  const hourly = range.key === '24h';
  const [result] = await HealthCheck.aggregate([
    { $match: match },
    {
      $facet: {
        totals: [{ $group: { _id: null, ...totals } }],
        percentile: [
          { $match: { success: true } },
          {
            $setWindowFields: {
              sortBy: { responseTimeMs: 1 },
              output: {
                position: { $documentNumber: {} },
                sampleSize: { $count: {}, window: { documents: ['unbounded', 'unbounded'] } },
              },
            },
          },
          { $match: { $expr: { $eq: ['$position', { $ceil: { $multiply: ['$sampleSize', 0.95] } }] } } },
          { $project: { _id: 0, responseTimeMs: 1 } },
        ],
        buckets: [
          { $group: { _id: { $dateTrunc: { date: '$checkedAt', unit: hourly ? 'hour' : 'day' } }, ...totals } },
        ],
      },
    },
  ]).allowDiskUse(true);

  const buckets = new Map(result.buckets.map((bucket) => [bucket._id.getTime(), bucket]));
  const step = hourly ? hour : day;
  const series = [];
  for (let time = Math.floor(range.from.getTime() / step) * step; time < range.to.getTime(); time += step) {
    series.push({ time: new Date(time), ...withUptime(buckets.get(time) ?? emptyTotals) });
  }

  return {
    reliability: {
      ...withUptime(result.totals[0] ?? emptyTotals),
      p95LatencyMs: result.percentile[0]?.responseTimeMs ?? null,
    },
    series,
  };
}

async function getAnalytics(key, monitorId, to = new Date()) {
  const range = { key, from: new Date(to.getTime() - rangeLengths[key]), to };
  const match = { checkedAt: { $gte: range.from, $lt: to } };
  if (monitorId) match.monitorId = monitorId;

  const [checks, incidents] = await Promise.all([
    summarizeChecks(match, range),
    summarizeIncidents(monitorId, range.from, range.to),
  ]);
  return { range, ...checks, incidents };
}

export async function getDashboard(range) {
  const [snapshots, analytics] = await Promise.all([getMonitorSnapshots(), getAnalytics(range)]);
  const monitors = { total: snapshots.length, up: 0, degraded: 0, down: 0, pending: 0, paused: 0 };
  for (const { enabled, status } of snapshots) {
    monitors[enabled ? status.toLowerCase() : 'paused']++;
  }
  return { ...analytics, monitors };
}

export async function getMonitorMetrics(id, range) {
  const latest = await requireMonitorHistory(id);
  const monitorId = new Types.ObjectId(id);
  const to = new Date();
  const [analytics, availability] = await Promise.all([
    getAnalytics(range, monitorId, to),
    HealthCheck.find({
      monitorId, checkedAt: { $gte: new Date(to.getTime() - rangeLengths[range]), $lt: to },
    }, { checkedAt: 1, success: 1 }).sort({ checkedAt: -1, _id: -1 }).limit(48).lean(),
  ]);

  return {
    ...analytics,
    status: getMonitorState(latest),
    lastCheckedAt: latest?.checkedAt ?? null,
    availability: availability.reverse(),
  };
}
