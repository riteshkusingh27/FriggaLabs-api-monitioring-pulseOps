import { HealthCheck } from '../models/health-check.js';
import { Monitor } from '../models/monitor.js';

export const monitorCheckStore = {
  findDue(now, activeIds, limit) {
    return Monitor.find({
      enabled: true,
      $or: [{ nextCheckAt: null }, { nextCheckAt: { $lte: now } }],
      _id: { $nin: activeIds },
    }, { _id: 1 }).sort({ nextCheckAt: 1, _id: 1 }).limit(limit).lean();
  },

  findEnabled(id) {
    return Monitor.findOne({ _id: id, enabled: true }).lean();
  },

  findLatestCheck(id) {
    return HealthCheck.findOne({ monitorId: id }).sort({ checkedAt: -1, _id: -1 }).lean();
  },

  findLatestIncidentTransition(id) {
    return HealthCheck.findOne({
      monitorId: id,
      transition: { $in: ['OPEN', 'RECOVER'] },
    }, { transition: 1 }).sort({ checkedAt: -1, _id: -1 }).lean();
  },

  async saveCheck(record) {
    try {
      await HealthCheck.create(record);
    } catch (error) {
      // A repeat after an ambiguous write acknowledgment uses the same generated ID.
      if (error.code !== 11000) throw error;
      if (error.keyPattern?._id === 1) return;
      if (!await HealthCheck.exists({ _id: record._id })) throw error;
    }
  },

  setNextCheck(monitor, nextCheckAt) {
    return Monitor.updateOne({
      _id: monitor._id,
      enabled: true,
      url: monitor.url,
      intervalSeconds: monitor.intervalSeconds,
      timeoutMs: monitor.timeoutMs,
      failureThreshold: monitor.failureThreshold,
      updatedAt: monitor.updatedAt ?? null,
      nextCheckAt: monitor.nextCheckAt ?? null,
    }, { $set: { nextCheckAt } }, { timestamps: false });
  },
};
