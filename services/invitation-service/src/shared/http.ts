import type { FastifyRequest } from 'fastify';
import { z } from 'zod';

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const emptyObject = z.strictObject({});

export function parseRequest<T>(schema: z.ZodType<T>, request: FastifyRequest): T {
  const parsed = schema.safeParse({ params: request.params, body: request.body, query: request.query });
  if (!parsed.success) {
    throw new ApiError(400, 'INVALID_INPUT', 'Invalid request input');
  }
  return parsed.data;
}
