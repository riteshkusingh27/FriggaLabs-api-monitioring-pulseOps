import { HttpError } from './errors.js';

const methods = ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'];

export function browserOrigins({ allowedOrigins, port }) {
  const approved = new Set([
    'http://127.0.0.1:5173',
    'http://localhost:5173',
    new URL('http://127.0.0.1:' + port).origin,
    new URL('http://localhost:' + port).origin,
    ...allowedOrigins,
  ]);

  return (request, response, next) => {
    response.vary('Origin');
    const origin = request.get('Origin');
    if (origin === undefined) return next();
    if (!approved.has(origin)) return next(new HttpError(403, 'Browser origin is not allowed'));

    response.set('Access-Control-Allow-Origin', origin);
    response.set('Access-Control-Expose-Headers', 'Location');
    const requestedMethod = request.get('Access-Control-Request-Method');
    if (request.method !== 'OPTIONS' || !requestedMethod) return next();

    const headers = (request.get('Access-Control-Request-Headers') || '')
      .split(',').map((header) => header.trim().toLowerCase()).filter(Boolean);
    response.vary('Access-Control-Request-Method');
    response.vary('Access-Control-Request-Headers');
    if (!methods.includes(requestedMethod) || headers.some((header) => header !== 'content-type')) {
      return next(new HttpError(403, 'Requested CORS method or headers are not supported'));
    }

    response.set('Access-Control-Allow-Methods', methods.join(', '));
    response.set('Access-Control-Allow-Headers', 'Content-Type');
    return response.status(204).end();
  };
}
