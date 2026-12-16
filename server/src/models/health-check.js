import mongoose from 'mongoose';
import { incidentTransitions, monitorStates } from '../incident-state.js';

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
    enum: ['http_status', 'timeout', 'dns', 'network', null],
    default: null,
  },
  consecutiveFailures: {
    type: Number,
    required: true,
    min: 0,
    validate: Number.isSafeInteger,
  },
  statusAfter: { type: String, required: true, enum: monitorStates },
  transition: { type: String, required: true, enum: incidentTransitions, default: 'NONE' },
  incidentId: { type: mongoose.Schema.Types.ObjectId, ref: 'HealthCheck' },
  checkedAt: { type: Date, required: true, default: Date.now },
}, { versionKey: false });

healthCheckSchema.index({ monitorId: 1, checkedAt: -1, _id: -1 });
healthCheckSchema.index({ checkedAt: -1 });
healthCheckSchema.index({ incidentId: 1 }, { unique: true, sparse: true });
healthCheckSchema.index(
  { checkedAt: -1, _id: -1 },
  { name: 'incident_open_history', partialFilterExpression: { transition: 'OPEN' } },
);

healthCheckSchema.pre('validate', function validateOutcome() {
  const hasStatusCode = this.statusCode != null;
  const hasSuccessStatus = this.statusCode >= 200 && this.statusCode < 300;

  if (this.transition === 'RECOVER') {
    if (!this.incidentId || this.incidentId.equals(this._id)) {
      this.invalidate('incidentId', 'A recovery requires the ID of its opening check.');
    }
  } else if (this.incidentId != null) {
    this.invalidate('incidentId', 'Only a recovery links to an opening check.');
  }

  if (this.success === true) {
    if (!hasSuccessStatus) this.invalidate('statusCode', 'A successful check requires a 2xx status.');
    if (this.errorType != null) this.invalidate('errorType', 'A successful check cannot record an error.');
    if (this.consecutiveFailures !== 0) this.invalidate('consecutiveFailures', 'A successful check resets the failure count to zero.');
    if (this.statusAfter !== 'UP') this.invalidate('statusAfter', 'A successful check leaves the monitor up.');
    if (this.transition === 'OPEN') this.invalidate('transition', 'A successful check cannot open an incident.');
  }

  if (this.success === false) {
    if (!this.errorType) this.invalidate('errorType', 'A failed check requires an error type.');
    if (this.consecutiveFailures < 1) this.invalidate('consecutiveFailures', 'A failed check increments the failure count.');
    if (this.statusAfter !== 'DEGRADED' && this.statusAfter !== 'DOWN') {
      this.invalidate('statusAfter', 'A failed check leaves the monitor degraded or down.');
    }
    if (this.transition === 'RECOVER' || (this.transition === 'OPEN' && this.statusAfter !== 'DOWN')) {
      this.invalidate('transition', 'Only a failed check that leaves the monitor down can open an incident.');
    }

    if (this.errorType === 'http_status') {
      if (!hasStatusCode || hasSuccessStatus) this.invalidate('statusCode', 'An HTTP failure requires a non-2xx status.');
    } else if (hasStatusCode) {
      this.invalidate('statusCode', 'A connection error or timeout has no HTTP status.');
    }
  }
});

export const HealthCheck = mongoose.model('HealthCheck', healthCheckSchema);
