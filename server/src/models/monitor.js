import mongoose from 'mongoose';

const MAX_TIMER_MS = 2_147_483_647;

const monitorSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  url: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2048,
    validate: {
      validator(value) {
        if (!/^https?:\/\//i.test(value)) return false;

        try {
          const url = new URL(value);
          return Boolean(url.hostname) && !url.username && !url.password;
        } catch {
          return false;
        }
      },
      message: 'URL must be an absolute HTTP or HTTPS endpoint without credentials.',
    },
  },
  description: { type: String, trim: true, maxlength: 1000 },
  intervalSeconds: {
    type: Number,
    required: true,
    default: 60,
    min: 1,
    max: Math.floor(MAX_TIMER_MS / 1000),
    validate: Number.isSafeInteger,
  },
  timeoutMs: {
    type: Number,
    required: true,
    default: 5000,
    min: 1,
    max: MAX_TIMER_MS,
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
}, { timestamps: true });

export const Monitor = mongoose.model('Monitor', monitorSchema);
