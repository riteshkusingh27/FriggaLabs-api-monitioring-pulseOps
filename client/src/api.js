import { useMutation, useQueryClient } from '@tanstack/react-query';

const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export async function requestJson(path, { method = 'GET', body, signal, base = baseUrl } = {}) {
  const response = await fetch(base + path, {
    method,
    signal,
    ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    const detail = payload?.details?.map(({ field, message }) => field + ': ' + message).join(' ');
    throw new Error(detail || payload?.error || 'The API could not complete this request.');
  }
  return payload;
}

export function readQuery(key, path, filters = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== undefined && value !== ''));
  return {
    queryKey: [...key, filters],
    queryFn: ({ signal }) => requestJson(path + (query.size ? '?' + query : ''), { signal }),
  };
}

const monitorChanges = {
  create: ({ body }) => requestJson('/monitors', { method: 'POST', body }),
  update: ({ id, body }) => requestJson('/monitors/' + id, { method: 'PATCH', body }),
  remove: ({ id }) => requestJson('/monitors/' + id, { method: 'DELETE' }),
  toggle: ({ id, enabled }) => requestJson('/monitors/' + id + '/status', { method: 'PATCH', body: { enabled } }),
  check: ({ id }) => requestJson('/monitors/' + id + '/check', { method: 'POST' }),
};

export function useMonitorActions() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ type, ...options }) => monitorChanges[type](options),
    onSuccess: () => Promise.all(['monitors', 'dashboard', 'incidents'].map(
      (area) => client.invalidateQueries({ queryKey: [area] }),
    )),
  });
}
