import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const api = request(createApp({ isDatabaseReady: () => true }));
const id = '507f1f77bcf86cd799439011';

it.each([
  '/api/incidents/invalid-id',
  '/api/incidents?monitorId=invalid-id',
  '/api/incidents?status=unknown',
  '/api/incidents?limit=101',
  `/api/monitors/${id}/incidents?page=0`,
  `/api/monitors/${id}/checks?success=yes`,
  `/api/monitors/${id}/checks?statusAfter=PAUSED`,
  '/api/monitors/invalid-id/checks',
])('validates %s with the shared error format', async (path) => {
  const { body } = await api.get(path).expect(400);
  expect(body).toMatchObject({ error: 'Invalid request', details: expect.any(Array) });
});
