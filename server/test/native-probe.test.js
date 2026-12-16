import { once } from 'node:events';
import { createServer } from 'node:http';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createLoopbackProbe } from './fixtures/loopback-probe.js';

const origin = 'http://127.0.0.1:4000/health';
const urlFor = (suffix) => origin + suffix;
const routes = ['', '/01', '/02', '/03'];
let fixture;
let probe;
let redirectDestinationRequests = 0;

beforeAll(async () => {
  fixture = createServer((request, response) => {
    switch (request.url) {
      case '/health':
        return response.writeHead(200).end('ok');
      case '/health/01':
        return response.writeHead(503).end('unavailable');
      case '/health/02': {
        const timer = setTimeout(() => response.writeHead(200).end('late'), 2000);
        response.once('close', () => clearTimeout(timer));
        return;
      }
      case '/health/03':
        return response.writeHead(302, { Location: '/destination' }).end();
      case '/destination':
        redirectDestinationRequests++;
        return response.writeHead(200).end();
      default:
        return response.writeHead(404).end();
    }
  }).listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  probe = createLoopbackProbe(fixture, routes.map(urlFor));
});

afterAll(async () => {
  await probe?.close();
  if (fixture?.listening) {
    await new Promise((resolve, reject) => fixture.close((error) => error ? reject(error) : resolve()));
  }
});

function check(path, timeoutMs = 5000) {
  return probe.check({ url: urlFor(path), timeoutMs }, new AbortController().signal);
}

it.each([['', 200, true, null], ['/01', 503, false, 'http_status']])(
  'records an actual HTTP %i response at %s',
  async (path, statusCode, success, errorType) => {
    await expect(check(path)).resolves.toMatchObject({ kind: 'result', statusCode, success, errorType });
  },
);

it('records an actual slow HTTP request as a timeout', async () => {
  await expect(check('/02', 150)).resolves.toMatchObject({
    kind: 'result', statusCode: null, success: false, errorType: 'timeout',
  });
});

it('records a redirect response without requesting its destination', async () => {
  await expect(check('/03')).resolves.toMatchObject({ statusCode: 302, success: false, errorType: 'http_status' });
  expect(redirectDestinationRequests).toBe(0);
});
