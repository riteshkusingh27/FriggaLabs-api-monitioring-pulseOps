import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDemoApp } from '../../demo-api/src/app.js';
import { createApp } from '../src/app.js';
import { HealthCheck } from '../src/models/health-check.js';
import { Monitor } from '../src/models/monitor.js';
import { monitorCheckStore } from '../src/services/monitor-check-store.js';
import { createMonitorWorker } from '../src/workers/monitor-worker.js';
import { createLoopbackProbe } from './fixtures/loopback-probe.js';

const testUri = process.env.PULSEOPS_TEST_MONGODB_URI;
const demoUrl = 'http://127.0.0.1:4000/health';
const dbName = 'pulseops_incidents_' + randomUUID().replaceAll('-', '');
const workerOptions = { allowedMonitorUrls: [demoUrl] };

describe.skipIf(!testUri)('incident lifecycle with MongoDB and the demo API', () => {
  let api;
  let demo;
  let demoServer;
  let worker;
  const newWorker = () => createMonitorWorker({
    ...workerOptions,
    probe: createLoopbackProbe(demoServer, workerOptions.allowedMonitorUrls),
  });

  beforeAll(async () => {
    await mongoose.connect(testUri, { dbName, serverSelectionTimeoutMS: 10_000 });
    await Promise.all([Monitor.init(), HealthCheck.init()]);
    demoServer = createDemoApp({ allowModeChanges: true }).listen(0, '127.0.0.1');
    await once(demoServer, 'listening');
    demo = request(demoServer);
    api = request(createApp({ ...workerOptions, isDatabaseReady: () => true, checkNow: (id) => worker.checkNow(id) }));
    worker = newWorker();
  }, 60_000);

  afterAll(async () => {
    try {
      await worker?.stop();
      if (demoServer?.listening) {
        await new Promise((resolve, reject) => demoServer.close((error) => error ? reject(error) : resolve()));
      }
      if (mongoose.connection.name === dbName && mongoose.connection.readyState === mongoose.STATES.connected) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  }, 60_000);

  it('persists one outage, recovers it after a worker restart, and assigns a new ID to the next outage', async () => {
    const { body: created } = await api.post('/api/monitors')
      .send({ name: 'Incident demo', url: demoUrl, failureThreshold: 2 })
      .expect(201);
    const id = created.data._id;
    const path = `/api/monitors/${id}`;
    const check = () => api.post(path + '/check').expect(200, { data: { status: 'checked' } });
    const changeMode = (mode) => demo.post('/mode').send({ mode }).expect(200);

    await api.get(path).expect(200, created);
    const { body: updated } = await api.patch(path).send({ name: 'Updated incident demo' }).expect(200);
    const { body: listed } = await api.get('/api/monitors?search=Updated&enabled=true').expect(200);
    expect(listed.data).toEqual([updated.data]);

    const { body: pending } = await api.get(`${path}/checks`).expect(200);
    expect(pending).toEqual({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0, status: 'PENDING' } });
    await check();
    await changeMode('unavailable');
    await check();
    const { body: degraded } = await api.get(`${path}/checks?limit=1`).expect(200);
    expect(degraded.meta.status).toBe('DEGRADED');
    expect(degraded.data[0]).toMatchObject({ statusCode: 503, transition: 'NONE', consecutiveFailures: 1 });
    await changeMode('healthy');
    await check();
    const { body: noIncidents } = await api.get(`${path}/incidents`).expect(200);
    expect(noIncidents.meta.total).toBe(0);

    await changeMode('unavailable');
    await check();
    await check();
    const { body: opened } = await api.get(`/api/incidents?monitorId=${id}&status=open`).expect(200);
    expect(opened.meta.total).toBe(1);
    const opening = opened.data[0];
    expect(opening).toMatchObject({ status: 'OPEN', durationMs: null, recoveredAt: null });

    await worker.stop();
    worker = newWorker();
    await check();
    const { body: repeated } = await api.get(`${path}/incidents`).expect(200);
    expect(repeated.data).toEqual([opening]);

    await api.patch(`${path}/status`).send({ enabled: false }).expect(200);
    await changeMode('healthy');
    expect(await worker.checkNow(id)).toBe('skipped');
    await api.post(path + '/check').expect(409);
    await api.get(`/api/incidents/${opening._id}`).expect(200, { data: opening });
    await api.patch(`${path}/status`).send({ enabled: true }).expect(200);
    await check();

    const { body: resolved } = await api.get(`/api/incidents/${opening._id}`).expect(200);
    expect(resolved.data.status).toBe('RESOLVED');
    expect(resolved.data.durationMs).toBe(Date.parse(resolved.data.recoveredAt) - Date.parse(opening.openedAt));
    expect(resolved.data.durationMs).toBeGreaterThan(0);

    const { body: upChecks } = await api.get(`${path}/checks?success=true&statusAfter=up&limit=1`).expect(200);
    const recovery = upChecks.data[0];
    expect(recovery).toMatchObject({
      _id: resolved.data.recoveryCheckId, statusCode: 200, statusAfter: 'UP',
      transition: 'RECOVER', incidentId: opening._id, consecutiveFailures: 0,
    });
    await monitorCheckStore.saveCheck(recovery);
    await expect(HealthCheck.create({ ...recovery, _id: new mongoose.Types.ObjectId() }))
      .rejects.toMatchObject({ code: 11000 });

    await api.patch(path).send({ failureThreshold: 1 }).expect(200);
    await changeMode('unavailable');
    await check();
    const { body: later } = await api.get(`${path}/incidents?limit=1`).expect(200);
    expect(later.meta).toMatchObject({ total: 2, totalPages: 2 });
    expect(later.data[0]).toMatchObject({ status: 'OPEN', monitorId: id });
    expect(later.data[0]._id).not.toBe(opening._id);
    const { body: secondPage } = await api.get(`${path}/incidents?page=2&limit=1`).expect(200);
    expect(secondPage.data[0]._id).toBe(opening._id);
    const { body: resolvedOnly } = await api.get(`${path}/incidents?status=RESOLVED`).expect(200);
    expect(resolvedOnly.data).toEqual([resolved.data]);

    await api.delete(path).expect(204);
    await api.get(path).expect(404);
    const { body: retained } = await api.get(`${path}/incidents`).expect(200);
    expect(retained.meta.total).toBe(2);
    await api.get(`${path}/checks`).expect(200);
    const missingId = new mongoose.Types.ObjectId();
    await api.get(`/api/incidents/${missingId}`).expect(404, { error: 'Incident not found' });
    await api.get(`/api/monitors/${missingId}/checks`).expect(404, { error: 'Monitor not found' });
  }, 60_000);
});
