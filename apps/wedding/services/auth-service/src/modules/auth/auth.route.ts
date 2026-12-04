import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError, emptyObject, parseRequest } from '@/shared/http';
import { emailSchema, newPasswordSchema } from '@/shared/identity';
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
      throw new ApiError(503, 'RATE_LIMITER_UNAVAILABLE', 'Login temporarily unavailable');
    });
    if (!allowed) {
      throw new ApiError(429, 'RATE_LIMITED', 'Too many login attempts');
    }

    const data = await auth.login(body.email, body.password, body.website).catch((error: unknown) => {
      request.log.warn({ event: 'login_failed' }, 'Login rejected');
      throw error;
    });
    if('user' in data && data.user)request.log.info({ userId: data.user.id }, 'User logged in');
    return reply.header('cache-control', 'no-store').send({ success: true, data });
  });

  app.post('/auth/totp',async(request,reply)=>{
    const {body}=parseRequest(z.strictObject({params:emptyObject,body:z.strictObject({challengeToken:z.string().regex(/^[A-Za-z0-9_-]{43}$/),code:z.string().min(6).max(32)})}),request);
    const data=await auth.verifyTotp(body.challengeToken,body.code,request.ip);
    return reply.header('cache-control','no-store').send({success:true,data});
  });
  app.post('/auth/totp/cancel',async(request,reply)=>{
    const {body}=parseRequest(z.strictObject({params:emptyObject,body:z.strictObject({challengeToken:z.string().regex(/^[A-Za-z0-9_-]{43}$/)})}),request);
    await auth.cancelTotp(body.challengeToken);
    return reply.header('cache-control','no-store').send({success:true,data:null});
  });
  app.post('/auth/admin-totp',async(request,reply)=>{
    const {body}=parseRequest(z.strictObject({params:emptyObject,body:z.strictObject({operation:z.enum(['status','begin','enable','disable']),password:z.string().max(128).default(''),code:z.string().max(32).default(''),enrollmentId:z.string().max(43).default('')})}),request);
    const token=/^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization??'')?.[1];
    const data=await auth.configureTotp(token,body.operation,body.password,body.code,body.enrollmentId,request.ip);
    if(body.operation==='enable'||body.operation==='disable')request.log.info({event:'admin_totp_'+body.operation},'Administrator verification configuration changed');
    return reply.header('cache-control','no-store').send({success:true,data});
  });
  app.post('/auth/change-password', async (request, reply) => {
    const { body } = parseRequest(z.object({ params: emptyObject, body: z.strictObject({
      current: z.string().min(1).max(128), password: newPasswordSchema, confirmation: newPasswordSchema,
    }) }).strict(), request);
    if (body.password !== body.confirmation) throw new ApiError(400, 'INVALID_PASSWORD_CHANGE', 'Passwords do not match');
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1];
    const data = await auth.changeAdminPassword(token, body.current, body.password, request.ip);
    request.log.info({ userId: data.user.id, event: 'admin_password_changed' }, 'Admin password changed');
    return reply.header('cache-control', 'no-store').send({ success: true, data });
  });

  app.get('/auth/password-session', async (request, reply) => {
    parseRequest(sessionRequest, request);
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1];
    const user = await auth.authenticate(token, true);
    return reply.header('cache-control', 'no-store').send({ success: true, data: user });
  });
  app.post('/auth/customer-password', async (request, reply) => {
    const { body } = parseRequest(z.object({ params: emptyObject, body: z.strictObject({
      current: z.string().max(128), password: newPasswordSchema, confirmation: newPasswordSchema,
    }) }).strict(), request);
    if (body.password !== body.confirmation) throw new ApiError(400, 'INVALID_PASSWORD_CHANGE', 'Passwords do not match');
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1];
    const data = await auth.changeCustomerPassword(token, body.current, body.password, request.ip);
    request.log.info({ userId: data.user.id, event: 'customer_password_changed' }, 'Customer password changed');
    return reply.header('cache-control', 'no-store').send({ success: true, data });
  });

  app.post('/auth/logout', async (request, reply) => {
    parseRequest(sessionRequest, request);
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
    await auth.logout(token);
    request.log.info('Session revoked');
    return reply.header('cache-control', 'no-store').send({ success: true, data: null });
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
    request.log.info({ actorId: user.id, route: request.routeOptions.url, method: request.method }, 'Admin request authorized');
  };
}
