import { isIP } from 'node:net';

const LOCAL_DEMO_URL = 'http://127.0.0.1:4000/health';
const INTERNAL_SUFFIXES = [
  '.localhost', '.local', '.internal', '.localdomain', '.lan', '.home.arpa', '.onion',
];

export function parseMonitorUrl(value) {
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\#]/.test(value)) return null;

  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function isSupportedMonitorTarget(url) {
  if (url.href === LOCAL_DEMO_URL) return true;

  const hostname = url.hostname;
  return hostname.length <= 253
    && hostname.includes('.')
    && !isIP(hostname)
    && hostname.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    && !INTERNAL_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

export function getApprovedMonitorUrl(value, allowedUrls) {
  const url = parseMonitorUrl(value);
  return url && isSupportedMonitorTarget(url) && allowedUrls.has(url.href) ? url : null;
}
