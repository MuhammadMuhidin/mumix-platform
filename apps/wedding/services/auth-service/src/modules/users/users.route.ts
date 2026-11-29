import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { emptyObject, parseRequest } from '@/shared/http';
import { emailSchema, newPasswordSchema } from '@/shared/identity';
import type { createUsersUseCases } from './users.usecase';

const createRequest = z.object({
  params: emptyObject,
  body: z.object({ email: emailSchema, password: newPasswordSchema }).strict(),
}).strict();

const userParams = z.object({ id: z.uuid() }).strict();
const expectedVersion = z.int().min(1).max(2_147_483_647);

const deactivateRequest = z.object({
  params: userParams,
  body: z.object({ expectedVersion }).strict(),
}).strict();

const resetPasswordRequest = z.object({
  params: userParams,
  body: z.object({ expectedVersion, password: newPasswordSchema }).strict(),
}).strict();

export function registerUsersRoutes(
  app: FastifyInstance,
  users: ReturnType<typeof createUsersUseCases>,
  requireAdmin: (request: FastifyRequest) => Promise<void>,
) {
  app.get('/users', { onRequest: requireAdmin }, async (request) => {
    parseRequest(z.strictObject({ params: emptyObject, body: z.undefined() }), request);
    return { success: true, data: await users.list() };
  });

  app.patch('/users/:id/activate', { onRequest: requireAdmin }, async (request) => {
    const { params, body } = parseRequest(deactivateRequest, request);
    const data = await users.activate(params.id, body.expectedVersion);
    request.log.info({ userId: data.id }, 'Customer activated');
    return { success: true, data };
  });

  app.post('/users', { onRequest: requireAdmin }, async (request, reply) => {
    const { body } = parseRequest(createRequest, request);
    const data = await users.create(body.email, body.password);
    request.log.info({ userId: data.id }, 'Customer created');
    return reply.code(201).send({ success: true, data });
  });

  app.patch('/users/:id/deactivate', { onRequest: requireAdmin }, async (request) => {
    const { params, body } = parseRequest(deactivateRequest, request);
    const data = await users.deactivate(params.id, body.expectedVersion);
    request.log.info({ userId: data.id }, 'Customer deactivated');
    return { success: true, data };
  });

  app.post('/users/:id/reset-password', { onRequest: requireAdmin }, async (request) => {
    const { params, body } = parseRequest(resetPasswordRequest, request);
    const data = await users.resetPassword(params.id, body.expectedVersion, body.password);
    request.log.info({ userId: data.id }, 'Customer password reset');
    return { success: true, data };
  });
}
