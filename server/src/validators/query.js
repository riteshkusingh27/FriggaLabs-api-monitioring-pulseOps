import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Use a valid MongoDB ObjectId.');
const objectIdParamsSchema = z.object({ id: objectIdSchema });

export const parseObjectIdParam = (_request, _response, next, id) => {
  objectIdParamsSchema.parse({ id });
  next();
};
export const queryBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');

const MAX_PAGE_SIZE = 100;
const queryInteger = (max) => z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(max));

export const paginationSchema = z.strictObject({
  page: queryInteger(Math.floor(Number.MAX_SAFE_INTEGER / MAX_PAGE_SIZE)).default(1),
  limit: queryInteger(MAX_PAGE_SIZE).default(20),
});
