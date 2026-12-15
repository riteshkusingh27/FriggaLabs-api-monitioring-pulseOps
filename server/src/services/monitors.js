import { HttpError } from '../middleware/errors.js';
import { Monitor } from '../models/monitor.js';
import { isSupportedMonitorTarget, parseMonitorUrl } from '../monitor-url.js';

const publicFields = { __v: 0 };
const updateOptions = { returnDocument: 'after', runValidators: true, projection: publicFields };

function requireMonitor(monitor) {
  if (!monitor) throw new HttpError(404, 'Monitor not found');
  return monitor;
}

export function createMonitorService(allowedUrls) {
  const approvedUrls = new Set(allowedUrls);

  function requireApprovedUrl(value) {
    const url = parseMonitorUrl(value);
    if (!url || !isSupportedMonitorTarget(url) || !approvedUrls.has(url.href)) {
      throw new HttpError(403, 'Monitoring URL is not approved');
    }
  }

  return {
    async create(configuration) {
      requireApprovedUrl(configuration.url);
      const monitor = await Monitor.create(configuration);
      return monitor.toObject({ versionKey: false });
    },

    async list({ page, limit, enabled }) {
      const filter = enabled === undefined ? {} : { enabled };
      const [monitors, total] = await Promise.all([
        Monitor.find(filter, publicFields).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        Monitor.countDocuments(filter),
      ]);
      return { data: monitors, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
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
        return requireMonitor(await Monitor.findByIdAndUpdate(id, { $set: { enabled } }, updateOptions).lean());
      }

      const current = requireMonitor(await Monitor.findById(id, { url: 1 }).lean());
      requireApprovedUrl(current.url);

      const updated = await Monitor.findOneAndUpdate(
        { _id: id, url: current.url },
        { $set: { enabled } },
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
