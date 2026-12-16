import { Types } from 'mongoose';
import { getMonitorState, incidentTransitions, legacyMonitorStates } from '../incident-state.js';
import { HttpError } from '../middleware/errors.js';
import { HealthCheck } from '../models/health-check.js';
import { Monitor } from '../models/monitor.js';
import { monitorCheckStore } from './monitor-check-store.js';

const newestFirst = { checkedAt: -1, _id: -1 };
const joinRecovery = {
  $lookup: {
    from: HealthCheck.collection.name,
    localField: '_id',
    foreignField: 'incidentId',
    pipeline: [{ $match: { transition: 'RECOVER' } }, { $project: { checkedAt: 1 } }],
    as: 'recoveries',
  },
};

const joinMonitor = {
  $lookup: {
    from: Monitor.collection.name,
    localField: 'monitorId',
    foreignField: '_id',
    pipeline: [{ $project: { name: 1 } }],
    as: 'monitors',
  },
};

function toIncident(opening) {
  const recovery = opening.recoveries[0];
  return {
    _id: opening._id,
    monitorId: opening.monitorId,
    monitorName: opening.monitors[0]?.name ?? null,
    errorType: opening.errorType,
    statusCode: opening.statusCode,
    status: recovery ? 'RESOLVED' : 'OPEN',
    openedAt: opening.checkedAt,
    recoveredAt: recovery?.checkedAt ?? null,
    recoveryCheckId: recovery?._id ?? null,
    durationMs: recovery ? Math.max(0, recovery.checkedAt - opening.checkedAt) : null,
  };
}

function pageMeta(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

export async function requireMonitorHistory(monitorId) {
  const latest = await monitorCheckStore.findLatestCheck(monitorId);
  if (!latest && !await Monitor.exists({ _id: monitorId })) {
    throw new HttpError(404, 'Monitor not found');
  }
  return latest;
}

export async function listIncidents({ monitorId, status, page, limit }) {
  const match = { transition: 'OPEN' };
  if (monitorId) match.monitorId = new Types.ObjectId(monitorId);

  const pipeline = [{ $match: match }, { $sort: newestFirst }];
  const data = [{ $skip: (page - 1) * limit }, { $limit: limit }];
  if (status) {
    pipeline.push(joinRecovery, { $match: { 'recoveries.0': { $exists: status === 'RESOLVED' } } });
  } else {
    data.push(joinRecovery);
  }
  data.push(joinMonitor);
  pipeline.push({ $facet: { data, count: [{ $count: 'total' }] } });

  const [result] = await HealthCheck.aggregate(pipeline);
  const total = result.count[0]?.total ?? 0;
  return { data: result.data.map(toIncident), meta: pageMeta(page, limit, total) };
}

export async function getIncident(id) {
  const [opening] = await HealthCheck.aggregate([
    { $match: { _id: new Types.ObjectId(id), transition: 'OPEN' } },
    joinRecovery,
    joinMonitor,
  ]);
  if (!opening) throw new HttpError(404, 'Incident not found');
  return toIncident(opening);
}

export async function listMonitorIncidents(id, query) {
  await requireMonitorHistory(id);
  return listIncidents({ ...query, monitorId: id });
}

export async function listMonitorChecks(id, { page, limit, success, statusAfter }) {
  const latest = await requireMonitorHistory(id);
  const filter = { monitorId: id };
  if (success !== undefined) filter.success = success;
  if (statusAfter === 'UP' || statusAfter === 'DEGRADED') {
    filter.$or = [
      { statusAfter },
      { statusAfter: { $in: legacyMonitorStates }, success: statusAfter === 'UP' },
    ];
  } else if (statusAfter) {
    filter.statusAfter = statusAfter;
  }

  const [checks, total] = await Promise.all([
    HealthCheck.find(filter).sort(newestFirst).skip((page - 1) * limit).limit(limit).lean(),
    HealthCheck.countDocuments(filter),
  ]);
  const data = checks.map((check) => ({
    ...check,
    statusAfter: getMonitorState(check),
    transition: incidentTransitions.includes(check.transition) ? check.transition : 'NONE',
  }));
  return { data, meta: { ...pageMeta(page, limit, total), status: getMonitorState(latest) } };
}

export async function summarizeIncidents(monitorId, from, to) {
  const match = { transition: 'OPEN' };
  if (monitorId) match.monitorId = monitorId;

  const inRange = (field) => ({ $and: [{ $gte: [field, from] }, { $lt: [field, to] }] });
  const [summary] = await HealthCheck.aggregate([
    { $match: match },
    joinRecovery,
    { $set: { resolvedAt: { $first: '$recoveries.checkedAt' } } },
    {
      $group: {
        _id: null,
        active: { $sum: { $cond: [{ $eq: [{ $size: '$recoveries' }, 0] }, 1, 0] } },
        opened: { $sum: { $cond: [inRange('$checkedAt'), 1, 0] } },
        resolved: { $sum: { $cond: [inRange('$resolvedAt'), 1, 0] } },
        meanTimeToResolveMs: {
          $avg: {
            $cond: [inRange('$resolvedAt'), { $max: [0, { $subtract: ['$resolvedAt', '$checkedAt'] }] }, null],
          },
        },
      },
    },
    { $project: { _id: 0 } },
  ]);
  return summary ?? { active: 0, opened: 0, resolved: 0, meanTimeToResolveMs: null };
}
