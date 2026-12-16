import { expect, it } from 'vitest';
import { getApprovedMonitorUrl } from '../src/monitor-url.js';

it('permits only explicitly approved URLs in the bounded demo path range', () => {
  const demo = 'http://127.0.0.1:4000/health/';
  const approved = new Set([demo + '01', demo + '49', demo + '50', demo + '01?extra=1']);

  expect(getApprovedMonitorUrl(demo + '01', approved)?.href).toBe(demo + '01');
  expect(getApprovedMonitorUrl(demo + '49', approved)?.href).toBe(demo + '49');
  expect(getApprovedMonitorUrl(demo + '02', approved)).toBeNull();
  expect(getApprovedMonitorUrl(demo + '50', approved)).toBeNull();
  expect(getApprovedMonitorUrl(demo + '01?extra=1', approved)).toBeNull();
});
