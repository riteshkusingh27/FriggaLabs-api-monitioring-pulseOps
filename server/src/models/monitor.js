import mongoose from 'mongoose';
import { parseMonitorUrl } from '../monitor-url.js';

const MAX_TIMER_MS = 2_147_483_647;
export const monitorLimits = {
  nameLength: 120,
  urlLength: 2048,
  descriptionLength: 1000,
  intervalSeconds: Math.floor(MAX_TIMER_MS / 1000),
  timeoutMs: MAX_TIMER_MS,
};

const monitorSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: monitorLimits.nameLength },
  url: {
    type: String,
    required: true,
    trim: true,
    maxlength: monitorLimits.urlLength,
    validate: {
      validator(value) {
        return Boolean(parseMonitorUrl(value));
      },
      message: 'URL must be an absolute HTTP or HTTPS endpoint without credentials or a fragment.',
    },
  },
  description: { type: String, trim: true, maxlength: monitorLimits.descriptionLength },
  intervalSeconds: {
    type: Number,
    required: true,
    default: 60,
    min: 1,
    max: monitorLimits.intervalSeconds,
    validate: Number.isSafeInteger,
  },
  timeoutMs: {
    type: Number,
    required: true,
    default: 5000,
    min: 1,
    max: monitorLimits.timeoutMs,
    validate: Number.isSafeInteger,
  },
  failureThreshold: {
    type: Number,
    required: true,
    default: 3,
    min: 1,
    validate: Number.isSafeInteger,
  },
  enabled: { type: Boolean, required: true, default: true },
  nextCheckAt: {
    type: Date,
    default() {
      return this.enabled ? new Date() : undefined;
    },
  },
}, { timestamps: true });

monitorSchema.index({ enabled: 1, nextCheckAt: 1, _id: 1 });

export const Monitor = mongoose.model('Monitor', monitorSchema);
