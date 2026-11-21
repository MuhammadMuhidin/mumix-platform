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

export const emptyObject = z.object({}).strict();

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, 'INVALID_INPUT', 'Invalid request input');
  return parsed.data;
}

export function parseRequest<T>(schema: z.ZodType<T>, request: FastifyRequest): T {
  parseInput(emptyObject, request.query);
  return parseInput(schema, { params: request.params, body: request.body });
}
