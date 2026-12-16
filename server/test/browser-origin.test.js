import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const approved = 'https://dashboard.example.test';
const app = request(createApp({ isDatabaseReady: () => true, allowedOrigins: [approved] }));

describe('browser origin policy', () => {
  it('answers a preflight for an explicitly approved frontend', async () => {
    const response = await app.options('/api/monitors')
      .set('Origin', approved)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type')
      .expect(204)
      .expect('Access-Control-Allow-Origin', approved)
      .expect('Vary', /Origin/);
    expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('allows the default local Vite frontend and requests without a browser origin', async () => {
    await app.get('/api/health').set('Origin', 'http://127.0.0.1:5173')
      .expect(200).expect('Access-Control-Allow-Origin', 'http://127.0.0.1:5173');
    await app.get('/api/health').expect(200, { status: 'ok' });
  });

  it('rejects origins outside the configured list before handling the request', async () => {
    const response = await app.get('/api/health')
      .set('Origin', 'https://unlisted.example.test').expect(403);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects preflight requests for unsupported headers', async () => {
    await app.options('/api/monitors').set('Origin', approved)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'x-unlisted').expect(403);
  });

  it('validates custom origins and reports only the invalid variable name', () => {
    const config = {
      MONGODB_URI: 'mongodb://127.0.0.1:27017/pulseops',
      CORS_ALLOWED_ORIGINS: JSON.stringify([approved]),
    };
    expect(loadConfig(config).allowedOrigins).toEqual([approved]);
    expect(() => loadConfig({ ...config, CORS_ALLOWED_ORIGINS: '["*"]' }))
      .toThrow('Missing or invalid environment variables: CORS_ALLOWED_ORIGINS');
  });
});
