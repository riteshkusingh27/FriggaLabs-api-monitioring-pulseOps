import { getMonitorState } from '../incident-state.js';
import { HealthCheck } from '../models/health-check.js';
import { Monitor } from '../models/monitor.js';

export async function getMonitorSnapshots(ids) {
  if (ids?.length === 0) return [];

  const snapshots = await Monitor.aggregate([
    ...(ids ? [{ $match: { _id: { $in: ids } } }] : []),
    {
      $lookup: {
        from: HealthCheck.collection.name,
        localField: '_id',
        foreignField: 'monitorId',
        pipeline: [
          { $sort: { checkedAt: -1, _id: -1 } },
          { $limit: 1 },
          { $project: { statusAfter: 1, checkedAt: 1, success: 1, responseTimeMs: 1 } },
        ],
        as: 'checks',
      },
    },
    { $project: { enabled: 1, latest: { $first: '$checks' } } },
  ]);

  return snapshots.map(({ _id, enabled, latest }) => ({
    _id,
    enabled,
    status: getMonitorState(latest),
    lastCheckedAt: latest?.checkedAt ?? null,
    lastResponseTimeMs: latest?.responseTimeMs ?? null,
  }));
}
