import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError, emptyObject, parseRequest } from '@/shared/http';
import { emailSchema } from '@/shared/identity';
import type { createAuthUseCases } from './auth.usecase';

type Auth = ReturnType<typeof createAuthUseCases>;

const loginRequest = z.object({
  params: emptyObject,
  body: z.object({
    email: emailSchema,
    password: z.string().min(1).max(128),
    website: z.string().max(255).default(''),
  }).strict(),
}).strict();

const sessionRequest = z.object({ params: emptyObject, body: z.undefined() }).strict();

function authenticateRequest(auth: Auth, request: FastifyRequest) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1];
  return auth.authenticate(token);
}

export function registerAuthRoutes(app: FastifyInstance, auth: Auth) {
  app.post('/auth/login', async (request, reply) => {
    const { body } = parseRequest(loginRequest, request);
    const allowed = await auth.allowLogin(request.ip, body.email).catch(() => {
      request.log.warn('Login rate limiter unavailable');
      return true;
    });
    if (!allowed) {
      throw new ApiError(429, 'RATE_LIMITED', 'Too many login attempts');
    }

    const data = await auth.login(body.email, body.password, body.website);
    request.log.info({ userId: data.user.id }, 'User logged in');
    return reply.header('cache-control', 'no-store').send({ success: true, data });
  });

  app.get('/auth/session', async (request, reply) => {
    parseRequest(sessionRequest, request);
    const user = await authenticateRequest(auth, request);
    return reply.header('cache-control', 'no-store').send({ success: true, data: user });
  });
}

export function createAdminGuard(auth: Auth) {
  return async (request: FastifyRequest) => {
    const user = await authenticateRequest(auth, request);
    if (user.role !== 'ADMIN') throw new ApiError(403, 'FORBIDDEN', 'Admin access is required');
  };
}
