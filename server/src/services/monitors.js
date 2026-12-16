import { HttpError } from '../middleware/errors.js';
import { Monitor } from '../models/monitor.js';
import { getApprovedMonitorUrl } from '../monitor-url.js';
import { getMonitorSnapshots } from './monitor-snapshots.js';

const publicFields = { __v: 0 };
const updateOptions = { returnDocument: 'after', runValidators: true, projection: publicFields };

function requireMonitor(monitor) {
  if (!monitor) throw new HttpError(404, 'Monitor not found');
  return monitor;
}

export function createMonitorService(allowedUrls) {
  const approvedUrls = new Set(allowedUrls);

  function requireApprovedUrl(value) {
    if (!getApprovedMonitorUrl(value, approvedUrls)) {
      throw new HttpError(403, 'Monitoring URL is not approved');
    }
  }

  return {
    async create(configuration) {
      requireApprovedUrl(configuration.url);
      const monitor = await Monitor.create(configuration);
      return monitor.toObject({ versionKey: false });
    },

    async list({ page, limit, enabled, search, includeStatus }) {
      const filter = enabled === undefined ? {} : { enabled };
      if (search) {
        const term = new RegExp(search.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'), 'i');
        filter.$or = [{ name: term }, { url: term }];
      }
      const [monitors, total] = await Promise.all([
        Monitor.find(filter, publicFields).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        Monitor.countDocuments(filter),
      ]);
      const meta = { page, limit, total, totalPages: Math.ceil(total / limit) };
      if (!includeStatus) return { data: monitors, meta };

      const snapshots = new Map((await getMonitorSnapshots(monitors.map(({ _id }) => _id)))
        .map(({ _id, status, lastCheckedAt, lastResponseTimeMs }) => [
          String(_id), { status, lastCheckedAt, lastResponseTimeMs },
        ]));
      return {
        data: monitors.map((monitor) => ({ ...monitor, ...snapshots.get(String(monitor._id)) })),
        meta,
      };
    },

    async get(id) {
      return requireMonitor(await Monitor.findById(id, publicFields).lean());
    },

    async update(id, configuration) {
      if (configuration.url !== undefined) requireApprovedUrl(configuration.url);
      return requireMonitor(await Monitor.findByIdAndUpdate(id, { $set: configuration }, updateOptions).lean());
    },

    async setStatus(id, enabled) {
      if (!enabled) {
        return requireMonitor(await Monitor.findByIdAndUpdate(
          id, { $set: { enabled }, $unset: { nextCheckAt: 1 } }, updateOptions,
        ).lean());
      }

      const current = requireMonitor(await Monitor.findById(id, publicFields).lean());
      requireApprovedUrl(current.url);
      if (current.enabled) return current;

      const updated = await Monitor.findOneAndUpdate(
        { _id: id, url: current.url, enabled: false },
        { $set: { enabled, nextCheckAt: new Date() } },
        updateOptions,
      ).lean();
      if (!updated) throw new HttpError(409, 'Monitor changed while being resumed. Retry the request.');
      return updated;
    },

    async remove(id) {
      const { deletedCount } = await Monitor.deleteOne({ _id: id });
      if (deletedCount === 0) throw new HttpError(404, 'Monitor not found');
    },
  };
}
