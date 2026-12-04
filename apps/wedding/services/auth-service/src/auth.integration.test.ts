import { createHash, randomUUID } from 'node:crypto';
import { hash } from 'argon2';
import {codeAt,openSecret} from '@/modules/auth/totp-crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAdminTotp } from '@/modules/auth/admin-totp';
import { createApp } from '@/app';
import { createAuthRepo, createAuthUseCases, createSessionStore } from '@/modules/auth';
import { createUsersRepo, createUsersUseCases } from '@/modules/users';
import { createPrisma } from '@/shared/prisma';
import { createRedis } from '@/shared/redis';

const { TEST_DATABASE_URL, TEST_REDIS_URL } = process.env;
if (Boolean(TEST_DATABASE_URL) !== Boolean(TEST_REDIS_URL)) {
  throw new Error('Set both TEST_DATABASE_URL and TEST_REDIS_URL to run integration tests.');
}

const runId = randomUUID();
const namespace = `auth-test:${runId}`;
const domain = `@${runId}.example.com`;
const adminEmail = `admin${domain}`;
const password = 'original test password';
const newPassword = 'replacement test password';
const ttlSeconds = 120;
const unknownId = 'db6cebb9-da2f-43c4-8e84-1d84245d5611';

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

describe.skipIf(!TEST_DATABASE_URL || !TEST_REDIS_URL)('auth and users with PostgreSQL and Redis', () => {
  let prisma: ReturnType<typeof createPrisma>;
  let redis: ReturnType<typeof createRedis>;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let adminId: string;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL || !TEST_REDIS_URL) throw new Error('Missing test infrastructure configuration');
    prisma = createPrisma(TEST_DATABASE_URL);
    redis = createRedis(TEST_REDIS_URL);
    await new Promise<void>((resolve, reject) => {
      redis.once('ready', resolve);
      redis.once('error', reject);
    });

    app = createApp({
      async checkReadiness() {
        await Promise.all([prisma.$queryRaw`SELECT 1`, redis.ping()]);
      },
      auth: createAuthUseCases(createAuthRepo(prisma), createSessionStore(redis, ttlSeconds, namespace),createAdminTotp(prisma,'a'.repeat(64))),
      users: createUsersUseCases(createUsersRepo(prisma)),
    }, false);
    const admin = await prisma.user.create({
      data: { email: adminEmail, passwordHash: await hash(password), role: 'ADMIN' },
    });
    adminId = admin.id;
    adminToken = await login(adminEmail);
  });

  afterAll(async () => {
    try {
      await app?.close();
      if (prisma) await prisma.user.deleteMany({ where: { email: { endsWith: domain } } });
    } finally {
      redis?.disconnect();
      await prisma?.$disconnect();
    }
  });

  async function login(email: string, candidate = credentials.get(email) ?? password) {
    const response = await app.inject({
      method: 'POST', url: '/auth/login', payload: { email, password: candidate },
    });
    expect(response.statusCode, response.body).toBe(200);
    const { data } = response.json<{ data: { sessionToken: string; expiresIn: number } }>();
    expect(data.expiresIn).toBe(ttlSeconds);
    expect(response.headers['cache-control']).toBe('no-store');
    return data.sessionToken;
  }

  const credentials = new Map<string,string>();
  async function createCustomer(email: string) {
    const response = await app.inject({
      method: 'POST', url: '/users', headers: bearer(adminToken), payload: { email },
    });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toEqual({
      success: true,
      data: { id: expect.any(String), email: email.trim().toLowerCase(), role: 'CUSTOMER', active: true, version: 1, credential: expect.stringMatching(/^[0-9a-f]{64}$/) },
    });
    const data=response.json<{data:{id:string;version:number;credential:string}}>().data;
    credentials.set(email.trim().toLowerCase(),data.credential);
    return data;
  }

  it('forces customer password setup and revokes all restricted sessions', async () => {
    const email = `first-password${domain}`;
    await createCustomer(email);
    const a=await login(email), b=await login(email);
    expect((await app.inject({url:'/auth/session',headers:bearer(a)})).statusCode).toBe(403);
    expect((await app.inject({url:'/auth/password-session',headers:bearer(a)})).json().data.mustChangePassword).toBe(true);
    const result=await app.inject({method:'POST',url:'/auth/customer-password',headers:bearer(a),payload:{current:'',password:newPassword,confirmation:newPassword}});
    expect(result.statusCode,result.body).toBe(200);
    expect((await app.inject({url:'/auth/session',headers:bearer(result.json().data.sessionToken)})).statusCode).toBe(200);
    for(const token of [a,b])expect((await app.inject({url:'/auth/session',headers:bearer(token)})).statusCode).toBe(401);
  });

  it('rejects caller-selected temporary credentials and expired password sessions',async()=>{
    const email=`deadline${domain}`;
    const override=await app.inject({method:'POST',url:'/users',headers:bearer(adminToken),payload:{email,password}});
    expect(override.statusCode).toBe(400);
    const user=await createCustomer(email);
    const token=await login(email);
    await prisma.user.update({where:{id:user.id},data:{temporaryPasswordExpiresAt:new Date(Date.now()-1000)}});
    expect((await app.inject({url:'/auth/password-session',headers:bearer(token)})).statusCode).toBe(401);
    expect((await app.inject({method:'POST',url:'/auth/customer-password',headers:bearer(token),payload:{current:'',password:newPassword,confirmation:newPassword}})).statusCode).toBe(401);
    expect((await app.inject({method:'POST',url:'/auth/login',payload:{email,password:user.credential}})).statusCode).toBe(401);
  });

  it('uses a Redis token with a TTL and returns only the session identity', async () => {
    const key = `${namespace}:session:${createHash('sha256').update(adminToken).digest('hex')}`;
    expect(await redis.ttl(key)).toBeGreaterThan(0);
    expect(await redis.ttl(key)).toBeLessThanOrEqual(ttlSeconds);
    const session = await app.inject({ url: '/auth/session', headers: bearer(adminToken) });
    expect(session.statusCode).toBe(200);
    expect(session.json()).toEqual({ success: true, data: { id: adminId, email: adminEmail, role: 'ADMIN' } });
    const email = `expired${domain}`;
    await createCustomer(email);
    const token = await login(email);
    const sessionKey = `${namespace}:session:${createHash('sha256').update(token).digest('hex')}`;
    await redis.pexpire(sessionKey, 0);
    expect((await app.inject({ url: '/auth/session', headers: bearer(token) })).statusCode).toBe(401);
  });

  it('revokes a logged-out session on the server', async () => {
    const email = `logout${domain}`;
    await createCustomer(email);
    const token = await login(email);
    const result = await app.inject({ method: 'POST', url: '/auth/logout', headers: bearer(token) });
    expect(result.statusCode).toBe(200);
    expect((await app.inject({ url: '/auth/session', headers: bearer(token) })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/auth/logout', headers: bearer(token) })).statusCode).toBe(200);
  });

  it('returns the same 401 for unknown email, wrong password and honeypot submissions', async () => {
    for (const payload of [
      { email: `missing${domain}`, password },
      { email: adminEmail, password: 'incorrect' },
      { email: adminEmail, password, website: 'filled' },
    ]) {
      const response = await app.inject({ method: 'POST', url: '/auth/login', payload });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({
        success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
      });
    }
  });

  it('enforces the Redis sliding window for repeated login requests', async () => {
    const payload = { email: `limited${domain}`, password, website: 'filled' };
    const attempts = await Promise.all(
      Array.from({ length: 11 }, () => app.inject({ method: 'POST', url: '/auth/login', payload })),
    );
    expect(attempts.filter(({ statusCode }) => statusCode === 401)).toHaveLength(10);
    const blocked = attempts.find(({ statusCode }) => statusCode === 429);
    expect(blocked?.json()).toMatchObject({ success: false, error: { code: 'RATE_LIMITED' } });
  });

  it('returns 401 without a session and 403 for customers on every admin endpoint', async () => {
    const email = `restricted${domain}`;
    const user = await createCustomer(email);
    const token = await login(email);
    for (const request of [
      { method: 'GET', url: '/users' },
      { method: 'PATCH', url: `/users/${user.id}/activate`, payload: { expectedVersion: 1 } },
      { method: 'POST', url: '/users', payload: { email: `blocked${domain}`, password } },
      { method: 'PATCH', url: `/users/${user.id}/deactivate`, payload: { expectedVersion: 1 } },
      { method: 'POST', url: `/users/${user.id}/reset-password`, payload: { expectedVersion: 1, password } },
    ] as const) {
      const unauthenticated = await app.inject(request);
      expect(unauthenticated.statusCode).toBe(401);
      expect(unauthenticated.json()).toMatchObject({ success: false, error: { code: 'UNAUTHENTICATED' } });
      const forbidden = await app.inject({ ...request, headers: bearer(token) });
      expect(forbidden.statusCode).toBe(403);
      expect(forbidden.json()).toMatchObject({ success: false, error: { code: 'FORBIDDEN' } });
    }
  });

  it('normalizes email and returns 409 for duplicate provisioning', async () => {
    const email = `DuPlicate${domain}`;
    const user = await createCustomer(` ${email} `);
    const duplicate = await app.inject({
      method: 'POST', url: '/users', headers: bearer(adminToken), payload: { email },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ success: false, error: { code: 'EMAIL_IN_USE' } });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('increments the version and invalidates every prior customer session on password reset', async () => {
    const email = `reset${domain}`;
    const user = await createCustomer(email);
    const tokens = await Promise.all([login(email), login(email)]);
    const reset = {
      method: 'POST', url: `/users/${user.id}/reset-password`, headers: bearer(adminToken),
      payload: { expectedVersion: user.version },
    } as const;
    const responses = await Promise.all([app.inject(reset), app.inject(reset)]);
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect(responses.find(({ statusCode }) => statusCode === 200)?.json()).toMatchObject({
      success: true, data: { id: user.id, active: true, version: 2 },
    });
    expect(responses.find(({ statusCode }) => statusCode === 409)?.json()).toMatchObject({
      success: false, error: { code: 'USER_UPDATE_CONFLICT' },
    });
    for (const token of tokens) {
      expect((await app.inject({ url: '/auth/session', headers: bearer(token) })).statusCode).toBe(401);
    }
    const oldLogin = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password:user.credential } });
    expect(oldLogin.statusCode).toBe(401);
    const successfulReset=responses.find(r=>r.statusCode===200);
    if(!successfulReset)throw new Error('Expected a successful password reset');
    const issued=successfulReset.json().data.credential;
    expect(issued).toMatch(/^[0-9a-f]{64}$/);expect(issued).not.toBe(user.credential);
    await login(email, issued);
  });

  it('rejects stale deactivation and revokes sessions after successful deactivation', async () => {
    const email = `disabled${domain}`;
    const user = await createCustomer(email);
    const token = await login(email);
    const request = {
      method: 'PATCH', url: `/users/${user.id}/deactivate`, headers: bearer(adminToken),
    } as const;
    expect((await app.inject({ ...request, payload: { expectedVersion: 2 } })).statusCode).toBe(409);
    const deactivated = await app.inject({ ...request, payload: { expectedVersion: 1 } });
    expect(deactivated.statusCode).toBe(200);
    expect(deactivated.json()).toMatchObject({ success: true, data: { id: user.id, active: false, version: 2 } });
    expect((await app.inject({ ...request, payload: { expectedVersion: 2 } })).statusCode).toBe(409);
    expect((await app.inject({ url: '/auth/session', headers: bearer(token) })).statusCode).toBe(401);
    const attempt = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password:user.credential } });
    expect(attempt.statusCode).toBe(401);

    const directory = await app.inject({ url: '/users', headers: bearer(adminToken) });
    expect(directory.statusCode).toBe(200);
    expect(directory.json().data).toContainEqual({
      id: user.id, email, role: 'CUSTOMER', deletedAt: expect.any(String), version: 2,
    });
    expect(directory.json().data).not.toContainEqual(expect.objectContaining({ id: adminId }));

    const activate = { ...request, url: `/users/${user.id}/activate` };
    expect((await app.inject({ ...activate, payload: { expectedVersion: 1 } })).statusCode).toBe(409);
    const activated = await app.inject({ ...activate, payload: { expectedVersion: 2 } });
    expect(activated.statusCode).toBe(200);
    expect(activated.json()).toMatchObject({ success: true, data: { id: user.id, active: true, version: 3 } });
    expect((await app.inject({ url: '/auth/session', headers: bearer(token) })).statusCode).toBe(401);
    await login(email);
  });

  it('returns 409 without updating admin or missing accounts', async () => {
    for (const id of [adminId, unknownId]) {
      const response = await app.inject({
        method: 'PATCH', url: `/users/${id}/deactivate`, headers: bearer(adminToken),
        payload: { expectedVersion: 1 },
      });
      expect(response.statusCode).toBe(409);
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: adminId } })).deletedAt).toBeNull();
  });

  it('changes own admin password, revokes all old sessions, and denies customers', async () => {
    const email = `self-admin${domain}`;
    await prisma.user.create({data:{email,passwordHash:await hash(password),role:'ADMIN'}});
    const old = await login(email), other = await login(email);
    const change = (token:string,current:string,confirmation=newPassword) => app.inject({
      method:'POST',url:'/auth/change-password',headers:bearer(token),payload:{current,password:newPassword,confirmation},
    });
    expect((await change(old,'incorrect')).statusCode).toBe(400);
    expect((await change(old,password,'not matching')).statusCode).toBe(400);
    const customerEmail = `self-customer${domain}`;
    await createCustomer(customerEmail);
    expect((await change(await login(customerEmail),password)).statusCode).toBe(403);
    const result=await change(old,password);
    expect(result.statusCode).toBe(200);
    const fresh=result.json().data.sessionToken;
    for(const token of [old,other])expect((await app.inject({url:'/auth/session',headers:bearer(token)})).statusCode).toBe(401);
    expect((await app.inject({url:'/auth/session',headers:bearer(fresh)})).statusCode).toBe(200);
    expect((await app.inject({method:'POST',url:'/auth/login',payload:{email,password}})).statusCode).toBe(401);
    await login(email,newPassword);
  });

  it('admin TOTP defaults off, binds enrollment, rejects challenge as session and consumes recovery once',async()=>{
    const email='totp'+domain;
    const account=await prisma.user.create({data:{email,passwordHash:await hash(password),role:'ADMIN'}});
    const old=await login(email),other=await login(email);
    const config=(token:string,operation:string,extra:Record<string,string>={})=>app.inject({method:'POST',url:'/auth/admin-totp',headers:bearer(token),payload:{operation,...extra}});
    expect((await config(old,'status')).json().data).toEqual({enabled:false});
    const begin=await config(old,'begin',{password});expect(begin.statusCode).toBe(200);
    const enrollment=begin.json().data.enrollmentId;
    const row=await prisma.user.findUniqueOrThrow({where:{id:account.id}});
    if(!row.totpPendingSecret)throw new Error('Expected a pending TOTP secret');
    const secret=openSecret(row.totpPendingSecret,'a'.repeat(64),'wedding',account.id);
    const code=codeAt(secret,Math.floor(Date.now()/30000));
    expect((await config(other,'enable',{password,code,enrollmentId:enrollment})).statusCode).toBe(401);
    const enabled=await config(old,'enable',{password,code,enrollmentId:enrollment});
    expect(enabled.statusCode).toBe(200);const codes=enabled.json().data.recoveryCodes as string[];
    expect(codes).toHaveLength(10);
    for(const token of [old,other])expect((await app.inject({url:'/auth/session',headers:bearer(token)})).statusCode).toBe(401);
    async function challenge(){const r=await app.inject({method:'POST',url:'/auth/login',payload:{email,password}});expect(r.statusCode).toBe(200);expect(r.json().data.sessionToken).toBeUndefined();return r.json().data.challengeToken as string;}
    const cancelled=await challenge();
    expect((await app.inject({method:'POST',url:'/auth/totp/cancel',payload:{challengeToken:cancelled}})).statusCode).toBe(200);
    expect((await app.inject({method:'POST',url:'/auth/totp',payload:{challengeToken:cancelled,code:codes[0]}})).statusCode).toBe(401);
    const raw=await challenge();
    expect((await app.inject({url:'/auth/session',headers:bearer(raw)})).statusCode).toBe(401);
    const verifyCode=(challengeToken:string,code:string)=>app.inject({method:'POST',url:'/auth/totp',payload:{challengeToken,code}});
    expect((await verifyCode(raw,code)).statusCode).toBe(401);
    const concurrent=await Promise.all([verifyCode(raw,codes[0]),verifyCode(raw,codes[0])]);
    expect(concurrent.map(r=>r.statusCode).sort()).toEqual([200,401]);
    const successfulChallenge=concurrent.find(r=>r.statusCode===200);
    if(!successfulChallenge)throw new Error('Expected a successful TOTP challenge');
    const verified=successfulChallenge.json().data.sessionToken;
    expect((await app.inject({url:'/auth/session',headers:bearer(verified)})).statusCode).toBe(200);
    const next=await challenge();expect((await verifyCode(next,codes[0])).statusCode).toBe(401);
    const disabled=await config(verified,'disable',{password,code:codes[1]});expect(disabled.statusCode).toBe(200);
    expect((await app.inject({url:'/auth/session',headers:bearer(verified)})).statusCode).toBe(401);
    expect((await verifyCode(next,codes[2])).statusCode).toBe(401);
    await login(email);
  });

  it('uses the envelope for unknown fields, invalid params, malformed JSON and unknown routes', async () => {
    for (const request of [
      { method: 'POST', url: '/auth/login', payload: { email: adminEmail, password, role: 'ADMIN' } },
      { method: 'GET', url: '/auth/session?unexpected=1' },
      { method: 'POST', url: '/users', payload: { email: adminEmail, password, role: 'ADMIN' } },
      { method: 'PATCH', url: '/users/invalid/deactivate', payload: { expectedVersion: 1 } },
      { method: 'POST', url: `/users/${adminId}/reset-password`, payload: { expectedVersion: '1', password } },
    ] as const) {
      const response = await app.inject({ ...request, headers: bearer(adminToken) });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        success: false, error: { code: 'INVALID_INPUT', message: 'Invalid request input' },
      });
    }

    const malformed = await app.inject({
      method: 'POST', url: '/auth/login', headers: { 'content-type': 'application/json' }, payload: '{',
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toMatchObject({ success: false, error: { code: 'INVALID_REQUEST' } });
    const malformedPath = await app.inject({ method: 'PATCH', url: '/users/%zz/deactivate' });
    expect(malformedPath.statusCode).toBe(400);
    expect(malformedPath.json()).toMatchObject({ success: false, error: { code: 'INVALID_REQUEST' } });
    const missing = await app.inject('/missing');
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });
});
