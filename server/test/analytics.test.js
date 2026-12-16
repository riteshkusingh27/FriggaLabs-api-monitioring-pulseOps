import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { HealthCheck } from '../src/models/health-check.js';
import { Monitor } from '../src/models/monitor.js';

const app = request(createApp({ isDatabaseReady: () => true }));
const testUri = process.env.PULSEOPS_TEST_MONGODB_URI;
const database = 'pulseops_analytics_' + randomUUID().replaceAll('-', '');

it.each(['/api/dashboard?range=60d', '/api/monitors/invalid/metrics'])('validates %s', async (path) => {
  const { body } = await app.get(path).expect(400);
  expect(body.error).toBe('Invalid request');
});

describe.skipIf(!testUri)('analytics with MongoDB', () => {
  beforeAll(() => mongoose.connect(testUri, { dbName: database, serverSelectionTimeoutMS: 10_000 }), 30_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.name === database && mongoose.connection.readyState === mongoose.STATES.connected) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  }, 30_000);

  it('returns null metrics for an empty range and computes exact percentile and incident durations', async () => {
    const { body: empty } = await app.get('/api/dashboard').expect(200);
    expect(empty.data.reliability).toEqual({
      checks: 0, successfulChecks: 0, uptimePercent: null, averageLatencyMs: null, p95LatencyMs: null,
    });
    expect(empty.data.incidents.meanTimeToResolveMs).toBeNull();

    const [monitor, paused, pending] = await Monitor.create([
      { name: 'Primary [health]', url: 'https://status.example.com/health' },
      { name: 'Paused', url: 'https://example.com/paused', enabled: false },
      { name: 'Pending', url: 'https://example.com/pending' },
    ]);
    const now = Date.now();
    const open = { success: false, statusAfter: 'DOWN', transition: 'OPEN', statusCode: 503,
      errorType: 'http_status', responseTimeMs: 800, consecutiveFailures: 3 };
    const successful = { success: true, statusAfter: 'UP', statusCode: 200, consecutiveFailures: 0 };
    const opened = await HealthCheck.create({ ...open, monitorId: monitor._id, checkedAt: new Date(now - 20_000) });
    await HealthCheck.insertMany([
      ...Array.from({ length: 19 }, (_, index) => ({
        ...successful, monitorId: monitor._id, responseTimeMs: index + 1, checkedAt: new Date(now - 60_000 - index),
      })),
      { ...successful, monitorId: monitor._id, responseTimeMs: 20, checkedAt: new Date(now - 10_000),
        transition: 'RECOVER', incidentId: opened._id },
      { ...open, monitorId: paused._id, checkedAt: new Date(now - 30_000) },
      { ...successful, monitorId: monitor._id, responseTimeMs: 300, checkedAt: new Date(now - 172_800_000) },
    ]);

    const response = await app.get('/api/dashboard?range=24h').expect(200);
    expect(response.body.data.monitors).toEqual({ total: 3, up: 1, degraded: 0, down: 0, pending: 1, paused: 1 });
    expect(response.body.data.reliability).toMatchObject({
      checks: 22, successfulChecks: 20, averageLatencyMs: 10.5, p95LatencyMs: 19,
      uptimePercent: 20 / 22 * 100,
    });
    expect(response.body.data.incidents).toEqual({ active: 1, opened: 2, resolved: 1, meanTimeToResolveMs: 10_000 });
    expect(response.body.data.series.reduce((sum, point) => sum + point.checks, 0)).toBe(22);

    const metrics = '/api/monitors/' + monitor._id + '/metrics';
    const { body: one } = await app.get(metrics + '?range=7d').expect(200);
    expect(one.data.status).toBe('UP');
    expect(one.data.reliability).toMatchObject({ checks: 22, successfulChecks: 21, p95LatencyMs: 20 });
    expect(one.data.availability).toHaveLength(22);
    expect(one.data.incidents.active).toBe(0);
    const allFailed = await app.get('/api/monitors/' + paused._id + '/metrics').expect(200);
    expect(allFailed.body.data.reliability).toEqual({
      checks: 1, successfulChecks: 0, uptimePercent: 0, averageLatencyMs: null, p95LatencyMs: null,
    });
    const pendingMetrics = await app.get('/api/monitors/' + pending._id + '/metrics').expect(200);
    expect(pendingMetrics.body.data.status).toBe('PENDING');
    expect(pendingMetrics.body.data.reliability.uptimePercent).toBeNull();
    const searched = await app.get('/api/monitors?search=%5Bhealth%5D&includeStatus=true').expect(200);
    expect(searched.body.data).toHaveLength(1);
    expect(searched.body.data[0]).toMatchObject({ name: monitor.name, status: 'UP', lastResponseTimeMs: 20 });
    const incident = await app.get('/api/incidents/' + opened._id).expect(200);
    expect(incident.body.data).toMatchObject({ monitorName: monitor.name, errorType: 'http_status', statusCode: 503 });
  }, 45_000);
});
