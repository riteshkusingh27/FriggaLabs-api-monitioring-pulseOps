import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

describe('GET /api/health', () => {
  it('returns 200 when the database is connected', async () => {
    const app = createApp({ isDatabaseReady: () => true });

    await request(app)
      .get('/api/health')
      .expect('Cache-Control', 'no-store')
      .expect(200, { status: 'ok' });
  });

  it('reflects an outage and recovery without restarting the app', async () => {
    let connected = false;
    const app = createApp({ isDatabaseReady: () => connected });

    await request(app).get('/api/health').expect(503, { status: 'unavailable' });

    connected = true;

    await request(app).get('/api/health').expect(200, { status: 'ok' });
  });

  it('returns JSON for unknown routes', async () => {
    const app = createApp({ isDatabaseReady: () => true });

    await request(app).get('/api/unknown').expect(404, { error: 'Route not found' });
  });
});

describe('server configuration', () => {
  it('defaults to port 3000', () => {
    const mongodbUri = 'mongodb://127.0.0.1:27017/pulseops';

    expect(loadConfig({ MONGODB_URI: mongodbUri })).toEqual({
      port: 3000,
      mongodbUri,
      allowedMonitorUrls: [],
      allowedOrigins: [],
      monitorConcurrency: 5,
      monitorPollMs: 1000,
    });
  });

  it('rejects missing, malformed, and out-of-range settings', () => {
    expect(() => loadConfig({})).toThrow('MONGODB_URI');
    expect(() => loadConfig({ PORT: '65536', MONGODB_URI: 'invalid' }))
      .toThrow('PORT, MONGODB_URI');
  });
});
