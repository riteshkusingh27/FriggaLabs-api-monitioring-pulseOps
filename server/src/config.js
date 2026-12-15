import { z } from 'zod';

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: z.string().trim().regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/),
});

export function loadConfig(environment = process.env) {
  const result = environmentSchema.safeParse(environment);

  if (!result.success) {
    const fields = result.error.issues.map(({ path }) => path.join('.'));
    throw new Error(`Missing or invalid environment variables: ${fields.join(', ')}`);
  }

  return {
    port: result.data.PORT,
    mongodbUri: result.data.MONGODB_URI,
  };
}
