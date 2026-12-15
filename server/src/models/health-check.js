import mongoose from 'mongoose';

const healthCheckSchema = new mongoose.Schema({
  monitorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Monitor',
    required: true,
  },
  statusCode: {
    type: Number,
    default: null,
    min: 100,
    max: 599,
    validate: (value) => value === null || Number.isInteger(value),
  },
  responseTimeMs: { type: Number, required: true, min: 0, validate: Number.isFinite },
  success: { type: Boolean, required: true },
  errorType: {
    type: String,
    enum: ['http_status', 'timeout', 'network', null],
    default: null,
  },
  consecutiveFailures: {
    type: Number,
    required: true,
    min: 0,
    validate: Number.isSafeInteger,
  },
  statusAfter: { type: String, required: true, enum: ['unknown', 'up', 'down'] },
  transition: { type: String, required: true, enum: ['none', 'down', 'recovered'], default: 'none' },
  checkedAt: { type: Date, required: true, default: Date.now },
}, { versionKey: false });

healthCheckSchema.index({ monitorId: 1, checkedAt: -1 });

healthCheckSchema.pre('validate', function validateOutcome() {
  const hasStatusCode = this.statusCode != null;
  const hasSuccessStatus = this.statusCode >= 200 && this.statusCode < 300;

  if (this.success === true) {
    if (!hasSuccessStatus) this.invalidate('statusCode', 'A successful check requires a 2xx status.');
    if (this.errorType != null) this.invalidate('errorType', 'A successful check cannot record an error.');
    if (this.consecutiveFailures !== 0) this.invalidate('consecutiveFailures', 'A successful check resets the failure count to zero.');
    if (this.statusAfter !== 'up') this.invalidate('statusAfter', 'A successful check leaves the monitor up.');
    if (this.transition === 'down') this.invalidate('transition', 'A successful check cannot mark the monitor down.');
  }

  if (this.success === false) {
    if (!this.errorType) this.invalidate('errorType', 'A failed check requires an error type.');
    if (this.consecutiveFailures < 1) this.invalidate('consecutiveFailures', 'A failed check increments the failure count.');
    if (this.transition === 'recovered' || (this.transition === 'down' && this.statusAfter !== 'down')) {
      this.invalidate('transition', 'A failed check can only transition to down.');
    }

    if (this.errorType === 'http_status') {
      if (!hasStatusCode || hasSuccessStatus) this.invalidate('statusCode', 'An HTTP failure requires a non-2xx status.');
    } else if (hasStatusCode) {
      this.invalidate('statusCode', 'A connection error or timeout has no HTTP status.');
    }
  }
});

export const HealthCheck = mongoose.model('HealthCheck', healthCheckSchema);
