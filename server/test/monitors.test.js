import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { Monitor } from '../src/models/monitor.js';

const monitorId = '507f1f77bcf86cd799439011';
const url = 'https://status.example.com/health';
const demoUrl = 'http://127.0.0.1:4000/health';
const monitor = { _id: monitorId, name: 'Status', url, enabled: true };
const app = createApp({ isDatabaseReady: () => true, allowedMonitorUrls: [url, demoUrl] });
const collectionPath = '/api/monitors';
const detailPath = `${collectionPath}/${monitorId}`;
const lean = (value) => ({ lean: async () => value });

afterEach(() => vi.restoreAllMocks());

describe('monitor management', () => {
  it.each([url, demoUrl])('creates a monitor for approved endpoint %s', async (approvedUrl) => {
    vi.spyOn(Monitor, 'create').mockImplementation(async (configuration) => (
      new Monitor({ ...configuration, _id: monitorId })
    ));

    const { body } = await request(app).post(collectionPath)
      .send({ name: ' Status ', url: approvedUrl })
      .expect('Location', detailPath)
      .expect(201);

    expect(body.data).toMatchObject({
      _id: monitorId,
      name: 'Status',
      url: approvedUrl,
      enabled: true,
      failureThreshold: 3,
    });
  });

  it('lists a filtered page and reports the matching count', async () => {
    const query = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: async () => [{ ...monitor, enabled: false }],
    };
    const find = vi.spyOn(Monitor, 'find').mockReturnValue(query);
    const count = vi.spyOn(Monitor, 'countDocuments').mockResolvedValue(5);

    await request(app).get(`${collectionPath}?page=2&limit=2&enabled=false`).expect(200, {
      data: [{ ...monitor, enabled: false }],
      meta: { page: 2, limit: 2, total: 5, totalPages: 3 },
    });

    expect(find).toHaveBeenCalledWith({ enabled: false }, { __v: 0 });
    expect(count).toHaveBeenCalledWith({ enabled: false });
    expect(query.sort).toHaveBeenCalledWith({ _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(2);
    expect(query.limit).toHaveBeenCalledWith(2);
  });

  it('retrieves and updates a monitor configuration', async () => {
    vi.spyOn(Monitor, 'findById').mockReturnValue(lean(monitor));
    const updated = { ...monitor, name: 'New name' };
    const update = vi.spyOn(Monitor, 'findByIdAndUpdate').mockReturnValue(lean(updated));

    await request(app).get(detailPath).expect(200, { data: monitor });
    await request(app).patch(detailPath).send({ name: 'New name' }).expect(200, { data: updated });
    expect(update).toHaveBeenCalledWith(monitorId, { $set: { name: 'New name' } }, expect.any(Object));
  });

  it('pauses a monitor and resumes it only with its approved URL', async () => {
    vi.spyOn(Monitor, 'findByIdAndUpdate').mockReturnValue(lean({ ...monitor, enabled: false }));
    vi.spyOn(Monitor, 'findById').mockReturnValue(lean({ ...monitor, enabled: false }));
    const resume = vi.spyOn(Monitor, 'findOneAndUpdate').mockReturnValue(lean(monitor));

    await request(app).patch(`${detailPath}/status`).send({ enabled: false })
      .expect(200, { data: { ...monitor, enabled: false } });
    await request(app).patch(`${detailPath}/status`).send({ enabled: true })
      .expect(200, { data: monitor });
    expect(resume).toHaveBeenCalledWith(
      { _id: monitorId, url, enabled: false },
      { $set: { enabled: true, nextCheckAt: expect.any(Date) } },
      expect.any(Object),
    );
  });

  it('deletes a monitor and returns 404 on a repeat request', async () => {
    const remove = vi.spyOn(Monitor, 'deleteOne')
      .mockResolvedValueOnce({ deletedCount: 1 })
      .mockResolvedValueOnce({ deletedCount: 0 });

    await request(app).delete(detailPath).expect(204, '');
    await request(app).delete(detailPath).expect(404, { error: 'Monitor not found' });
    expect(remove).toHaveBeenCalledWith({ _id: monitorId });
  });
});

describe('monitor request errors', () => {
  it.each([
    ['get', '/api/monitors/bad-id', undefined],
    ['get', '/api/monitors?enabled=no', undefined],
    ['get', '/api/monitors?limit=101', undefined],
    ['get', '/api/monitors?page=0', undefined],
    ['post', collectionPath, { name: 'Invalid', url: 'ftp://example.com' }],
    ['post', collectionPath, { name: 'Invalid', url, timeoutMs: '5000' }],
    ['patch', detailPath, {}],
    ['patch', detailPath, { enabled: false }],
    ['patch', `${detailPath}/status`, { enabled: 'false' }],
  ])('validates %s %s', async (method, path, body) => {
    const call = request(app)[method](path);
    if (body) call.send(body);
    const result = await call.expect(400);
    expect(result.body).toMatchObject({ error: 'Invalid request', details: expect.any(Array) });
  });

  it('returns JSON for malformed request bodies', async () => {
    await request(app).post(collectionPath).type('json').send('{"name":')
      .expect(400, { error: 'Malformed JSON' });
  });

  it.each([
    'https://status.example.com/other',
    'https://status.example.com/health?extra=1',
    'http://127.0.0.1:4000/other',
    'http://172.16.0.20/health',
  ])('rejects an unapproved endpoint %s', async (unapprovedUrl) => {
    const create = vi.spyOn(Monitor, 'create');
    await request(app).post(collectionPath).send({ name: 'Status', url: unapprovedUrl })
      .expect(403, { error: 'Monitoring URL is not approved' });
    expect(create).not.toHaveBeenCalled();
  });

  it('requires an explicit approval even for the demo endpoint', async () => {
    const lockedApp = createApp({ isDatabaseReady: () => true });
    await request(lockedApp).post(collectionPath).send({ name: 'Demo', url: demoUrl }).expect(403);
  });

  it('rejects an unapproved replacement URL and prevents resuming an unapproved existing URL', async () => {
    vi.spyOn(Monitor, 'findById').mockReturnValue(lean({ url: 'https://previous.example.com/health' }));
    const update = vi.spyOn(Monitor, 'findOneAndUpdate');

    await request(app).patch(detailPath).send({ url: 'https://other.example.com/health' }).expect(403);
    await request(app).patch(`${detailPath}/status`).send({ enabled: true }).expect(403);
    expect(update).not.toHaveBeenCalled();
  });

  it('handles missing records on reads, updates, and status changes', async () => {
    vi.spyOn(Monitor, 'findById').mockReturnValue(lean(null));
    vi.spyOn(Monitor, 'findByIdAndUpdate').mockReturnValue(lean(null));

    await request(app).get(detailPath).expect(404, { error: 'Monitor not found' });
    await request(app).patch(detailPath).send({ name: 'Missing' }).expect(404);
    await request(app).patch(`${detailPath}/status`).send({ enabled: false }).expect(404);
    await request(app).patch(`${detailPath}/status`).send({ enabled: true }).expect(404);
  });

  it('returns a conflict if a monitor changes during resume', async () => {
    vi.spyOn(Monitor, 'findById').mockReturnValue(lean({ url }));
    vi.spyOn(Monitor, 'findOneAndUpdate').mockReturnValue(lean(null));

    await request(app).patch(`${detailPath}/status`).send({ enabled: true }).expect(409);
  });
});

describe('approved monitor URL configuration', () => {
  const env = { MONGODB_URI: 'mongodb://127.0.0.1:27017/pulseops' };

  it('normalizes explicitly approved endpoints', () => {
    expect(loadConfig({ ...env, MONITOR_ALLOWED_URLS: '["https://STATUS.example.com:443/health"]' })
      .allowedMonitorUrls).toEqual([url]);
  });

  it.each(['not-json', '{}', '["http://127.0.0.1:4001/health"]', '["http://db.internal/health"]'])(
    'rejects invalid configuration %s',
    (MONITOR_ALLOWED_URLS) => {
      expect(() => loadConfig({ ...env, MONITOR_ALLOWED_URLS })).toThrow('MONITOR_ALLOWED_URLS');
    },
  );
});
