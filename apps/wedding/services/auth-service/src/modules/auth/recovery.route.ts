import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { emptyObject, parseRequest } from '@/shared/http';
import { newPasswordSchema } from '@/shared/identity';
import type { WeddingRecovery } from './customer-recovery';

const requestInput = z.strictObject({ params: emptyObject, body: z.strictObject({ email: z.string().max(512) }) });
const changeInput = z.strictObject({
  params: emptyObject,
  body: z.strictObject({ token: z.string().max(64), password: newPasswordSchema, confirmation: newPasswordSchema })
    .refine(({ password, confirmation }) => password === confirmation),
});

export function registerRecoveryRoutes(app: FastifyInstance, recovery: Pick<WeddingRecovery, 'request' | 'consume' | 'confirmEmailChange'>) {
  app.post('/auth/password-email/request', async (request, reply) => {
    const { body } = parseRequest(requestInput, request);
    await recovery.request(body.email, request.ip);
    return reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer')
      .send({ success: true, data: { status: 'requested' } });
  });

  app.post('/auth/password-email/confirm-email', async (request, reply) => {
    const { body } = parseRequest(z.strictObject({
      params: emptyObject, body: z.strictObject({ token: z.string().max(64), operation: z.literal('confirm-email') }),
    }), request);
    const status = await recovery.confirmEmailChange(body.token, request.ip);
    if (status === 'changed' || status === 'setup_required') request.log.info({ event: 'customer_email_confirmed' }, 'Customer email confirmed');
    return reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer')
      .send({ success: true, data: { status } });
  });
  app.post('/auth/password-email/change', async (request, reply) => {
    const { body } = parseRequest(changeInput, request);
    const status = await recovery.consume(body.token, body.password, request.ip);
    if (status === 'changed') request.log.info({ event: 'customer_password_recovered' }, 'Customer password changed');
    return reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer')
      .send({ success: true, data: { status } });
  });
}
