import request from 'supertest';
import { expect, it } from 'vitest';
import { createDemoApp } from '../../demo-api/src/app.js';

it('switches between healthy, unavailable, and slow demo responses', async () => {
  const demo = request(createDemoApp({ slowResponseMs: 30, allowModeChanges: true }));
  await demo.get('/health').expect(200, { status: 'ok' });
  await demo.post('/mode').send({ mode: 'unavailable' }).expect(200, { mode: 'unavailable' });
  await demo.get('/health').expect(503, { status: 'unavailable' });
  await demo.post('/mode').send({ mode: 'invalid' }).expect(400);
  await demo.post('/mode').send({ mode: 'slow' }).expect(200, { mode: 'slow' });
  const startedAt = performance.now();
  await demo.get('/health').expect(200, { status: 'ok' });
  expect(performance.now() - startedAt).toBeGreaterThanOrEqual(25);
});

it('exposes mode controls only when explicitly enabled', async () => {
  const demo = request(createDemoApp());
  await demo.get('/mode').expect(404);
  await demo.post('/mode').send({ mode: 'unavailable' }).expect(404);
  await demo.get('/health').expect(200);
});

it('serves numbered demo endpoints with the same mode as the base endpoint', async () => {
  const demo = request(createDemoApp({ allowModeChanges: true }));
  await demo.get('/health/01').expect(200);
  await demo.get('/health/49').expect(200);
  await demo.get('/health/00').expect(404);
  await demo.get('/health/50').expect(404);
  await demo.post('/mode').send({ mode: 'unavailable' }).expect(200);
  await demo.get('/health/01').expect(503);
});
