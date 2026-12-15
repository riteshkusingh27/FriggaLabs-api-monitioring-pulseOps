import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function routeNotFound(_request, response) {
  response.status(404).json({ error: 'Route not found' });
}

export function handleError(error, _request, response, next) {
  if (response.headersSent) return next(error);

  if (error instanceof ZodError) {
    const details = error.issues.map(({ path, message }) => ({
      field: path.join('.') || 'request',
      message,
    }));
    return response.status(400).json({ error: 'Invalid request', details });
  }

  if (error instanceof HttpError) {
    return response.status(error.status).json({ error: error.message });
  }

  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({ error: 'Malformed JSON' });
  }

  if (error.status >= 400 && error.status < 500) {
    return response.status(error.status).json({
      error: error.status === 413 ? 'Request body is too large' : 'Invalid request',
    });
  }

  console.error('Request failed:', error.name);
  return response.status(500).json({ error: 'Internal server error' });
}
