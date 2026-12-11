import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { hash } from 'argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { createAuthRepo, createAuthUseCases, createSessionStore } from '@/modules/auth';
import { createUsersRepo, createUsersUseCases } from '@/modules/users';
import { createPrisma } from '@/shared/prisma';
import { createRedis } from '@/shared/redis';
import { createPostgresSessionStore } from '@/modules/auth/auth.postgres-session';
import { createWeddingRecovery } from '@/modules/auth/customer-recovery';
import { createWeddingNotificationRelay } from '@/modules/auth/notification-relay';
import { openToken } from '@/shared/password-email/index.mjs';

const { TEST_DATABASE_URL, TEST_REDIS_URL } = process.env;
if (Boolean(TEST_DATABASE_URL) !== Boolean(TEST_REDIS_URL)) {
  throw new Error('Set both TEST_DATABASE_URL and TEST_REDIS_URL to run integration tests.');
}

const password = 'original test password';
const newPassword = 'replacement test password';
const ttlSeconds = 120;
const unknownId = 'db6cebb9-da2f-43c4-8e84-1d84245d5611';

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

describe.skipIf(!TEST_DATABASE_URL || !TEST_REDIS_URL).each(['redis', 'postgres'] as const)('auth and users with %s session state', (backend) => {
  const runId = randomUUID();
  const namespace = `auth-test:${runId}`;
  const domain = `@${runId}.example.com`;
  const adminEmail = `admin${domain}`;
  let prisma: ReturnType<typeof createPrisma>;
  let redis: ReturnType<typeof createRedis> | undefined;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let adminId: string;
  let recovery: ReturnType<typeof createWeddingRecovery>;
  const testKey = randomBytes(32).toString('hex');
  const relayToken=randomBytes(32).toString('hex');

  beforeAll(async () => {
    if (!TEST_DATABASE_URL || !TEST_REDIS_URL) throw new Error('Missing test infrastructure configuration');
    prisma = createPrisma(TEST_DATABASE_URL);
    if (backend === 'redis') {
      const client = createRedis(TEST_REDIS_URL);
      redis = client;
      await new Promise<void>((resolve, reject) => {
        client.once('ready', resolve);
        client.once('error', reject);
      });
    }

    recovery = createWeddingRecovery(prisma, () => 'http://localhost:3000', { SMTP_OUTBOX_KEY: testKey });
    app = createApp({
      recovery,
      async checkReadiness() {
        await prisma.$queryRaw`SELECT 1`;
        if (redis) await redis.ping();
      },
      auth: createAuthUseCases(createAuthRepo(prisma, recovery), redis ? createSessionStore(redis, ttlSeconds, namespace) : createPostgresSessionStore(prisma, ttlSeconds, namespace)),
      users: createUsersUseCases(createUsersRepo(prisma, recovery)),
    }, false);
    createWeddingNotificationRelay(prisma,relayToken,'http://order.example.test','http://invitation.example.test').register(app);
    const admin = await prisma.user.create({
      data: { email: adminEmail, passwordHash: await hash(password), role: 'ADMIN' },
    });
    adminId = admin.id;
    adminToken = await login(adminEmail);
  });

  afterAll(async () => {
    try {
      await app?.close();
      if (prisma) {
        await prisma.$executeRaw`DELETE FROM wedding_auth_sessions WHERE namespace=${namespace}`;
        await prisma.$executeRaw`DELETE FROM wedding_auth_login_windows WHERE namespace=${namespace}`;
        await prisma.$executeRaw`DELETE FROM notification_outbox o USING "User" u WHERE o.scope_id=u.id AND u.email LIKE ${'%' + domain}`;
        await prisma.$executeRaw`DELETE FROM customer_password_outbox o USING customer_password_tokens t, "User" u
          WHERE o.id=t.id AND u.id=t.account_id AND u.email LIKE ${'%' + domain}`;
        await prisma.$executeRaw`DELETE FROM customer_password_tokens t USING "User" u
          WHERE u.id=t.account_id AND u.email LIKE ${'%' + domain}`;
        await prisma.user.deleteMany({ where: { email: { endsWith: domain } } });
      }
    } finally {
      redis?.disconnect();
      await prisma?.$disconnect();
    }
  });

  async function login(email: string, candidate = password) {
    const response = await app.inject({
      method: 'POST', url: '/auth/login', payload: { email, password: candidate },
    });
    expect(response.statusCode, response.body).toBe(200);
    const { data } = response.json<{ data: { sessionToken: string; expiresIn: number } }>();
    expect(data.expiresIn).toBe(ttlSeconds);
    expect(response.headers['cache-control']).toBe('no-store');
    return data.sessionToken;
  }

  async function provisionCustomer(email: string) {
    const response = await app.inject({
      method: 'POST', url: '/users', headers: bearer(adminToken), payload: { email },
    });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toEqual({ success: true, data: {
      id: expect.any(String), email: email.trim().toLowerCase(), role: 'CUSTOMER', active: true, version: 1,
    } });
    return response.json<{ data: { id: string; email: string; version: number } }>().data;
  }

  it('accepts only authenticated internal invitation events and deduplicates relay retries',async()=>{
    const customer=await provisionCustomer('notification'+domain);
    const orderId=randomUUID();
    const payload={kind:'invitation.assigned',accountId:customer.id,orderId,deadline:null,validUntil:new Date(Date.now()+3600000).toISOString()};
    const url='/internal/system-notifications';
    expect((await app.inject({method:'POST',url,payload})).statusCode).toBe(401);
    const credential=createHmac('sha256',relayToken).update('mumix/wedding/system-notification/v1').digest('hex');
    const headers=bearer(credential);
    expect((await app.inject({method:'POST',url,headers,payload:{...payload,to:'untrusted@example.test'}})).statusCode).toBe(400);
    for(let i=0;i<2;i++)expect((await app.inject({method:'POST',url,headers,payload})).statusCode).toBe(202);
    const jobs=await prisma.$queryRaw<{kind:string;subject_id:string}[]>`SELECT kind,subject_id FROM notification_outbox WHERE scope_id=${customer.id}::uuid`;
    expect(jobs).toEqual([{kind:'invitation.assigned',subject_id:orderId}]);
  });

  async function queuedToken(user: { id: string; email: string }, purpose: 'setup' | 'reset' | 'email-change') {
    const [job] = await prisma.$queryRaw<{ id: string; expires_at: Date; payload: string }[]>`
      SELECT t.id,t.expires_at,o.payload FROM customer_password_tokens t JOIN customer_password_outbox o ON o.id=t.id
      WHERE t.account_id=${user.id}::uuid AND t.purpose=${purpose} AND t.revoked_at IS NULL AND t.consumed_at IS NULL
      ORDER BY t.issued_at DESC LIMIT 1`;
    expect(job).toBeDefined();
    return openToken(job.payload, testKey, {
      product: 'wedding', purpose, jobId: job.id, accountId: user.id, email: user.email, expiresAt: job.expires_at,
    });
  }

  function consume(token: string, candidate = password) {
    return app.inject({ method: 'POST', url: '/auth/password-email/change', remoteAddress: '192.0.2.10',
      payload: { token, password: candidate, confirmation: candidate } });
  }

  async function createCustomer(email: string) {
    const user = await provisionCustomer(email);
    expect((await consume(await queuedToken(user, 'setup'))).json().data.status).toBe('changed');
    return { ...user, version: user.version + 1 };
  }

  it('rejects caller-selected credentials and sets passwords only through the email link', async () => {
    const email = `first-password${domain}`;
    const override = await app.inject({ method: 'POST', url: '/users', headers: bearer(adminToken), payload: { email, password } });
    expect(override.statusCode).toBe(400);
    const user = await provisionCustomer(email);
    const token = await queuedToken(user, 'setup');
    for (const candidate of [password, token]) {
      const attempt = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: candidate } });
      expect(attempt.statusCode).toBe(401);
    }
    const responses = await Promise.all([consume(token), consume(token)]);
    expect(responses.map(response => response.json().data.status).sort()).toEqual(['changed', 'invalid']);
    expect((await consume(token)).json().data.status).toBe('invalid');
    const session = await login(email);
    expect((await app.inject({ url: '/auth/session', headers: bearer(session) })).statusCode).toBe(200);
  });

  it('keeps the current email and hash until explicit confirmation and preserves the account', async () => {
    const user = await createCustomer(`old-email${domain}`);
    const oldHash = (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash;
    const session = await login(user.email);
    const nextEmail = `new-email${domain}`;
    const target = { id: user.id, email: nextEmail };
    const payload = { expectedVersion: user.version, email: nextEmail, action: 'request' };
    const url = `/users/${user.id}/email`;
    const submit = (body: object) => app.inject({ method: 'PATCH', url, headers: bearer(adminToken), payload: body });
    const confirm = (token: string) => app.inject({ method: 'POST', url: '/auth/password-email/confirm-email',
      remoteAddress: '192.0.2.32', payload: { token, operation: 'confirm-email' } });
    expect((await app.inject({ method: 'PATCH', url, headers: bearer(session), payload })).statusCode).toBe(403);
    const response = await submit(payload);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().data).toEqual({ id: user.id, email: user.email });
    const rejectLogin = (email: string) => app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    expect((await rejectLogin(nextEmail)).statusCode).toBe(401);
    await login(user.email);
    expect((await app.inject({ url: '/auth/session', headers: bearer(session) })).statusCode).toBe(200);
    const first = await queuedToken(target, 'email-change');
    await prisma.$executeRaw`UPDATE customer_password_tokens SET expires_at=now()-interval '1 second', issued_at=now()-interval '2 minutes'
      WHERE account_id=${user.id}::uuid AND purpose='email-change'`;
    expect((await confirm(first)).json().data.status).toBe('expired');
    expect((await submit({ expectedVersion: user.version, action: 'resend' })).statusCode).toBe(200);
    const fresh = await queuedToken(target, 'email-change');
    expect((await confirm(first)).json().data.status).toBe('invalid');
    expect((await app.inject({ url: '/auth/password-email/confirm-email' })).statusCode).toBe(404);
    const results = await Promise.all([confirm(fresh), confirm(fresh)]);
    expect(results.map(result => result.json().data.status).sort()).toEqual(['changed', 'invalid']);
    expect((await app.inject({ url: '/auth/session', headers: bearer(session) })).statusCode).toBe(401);
    expect((await app.inject({ url: '/auth/session', headers: bearer(adminToken) })).statusCode).toBe(200);
    expect((await rejectLogin(user.email)).statusCode).toBe(401);
    await login(nextEmail);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({
      email: nextEmail, passwordHash: oldHash, email_verified_at: expect.any(Date), deletedAt: null,
    });
    const [notice] = await prisma.$queryRaw<{ payload: string; status: string }[]>`
      SELECT payload,status FROM customer_email_change_notices WHERE account_id=${user.id}::uuid`;
    expect(notice.status).toBe('queued');
    expect(notice.payload).not.toContain(user.email);
  });

  it('issues a new setup link when an account confirms email before choosing a password', async () => {
    const user = await provisionCustomer(`awaiting-setup${domain}`);
    const setup = await queuedToken(user, 'setup');
    const target = { id: user.id, email: `substituted-setup${domain}` };
    const hashBefore = (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash;
    const request = await app.inject({
      method: 'PATCH', url: `/users/${user.id}/email`, headers: bearer(adminToken),
      payload: { action: 'request', email: target.email, expectedVersion: user.version },
    });
    expect(request.statusCode,request.body).toBe(200);
    const link = await queuedToken(target, 'email-change');
    const confirmation = await app.inject({
      method: 'POST', url: '/auth/password-email/confirm-email', remoteAddress: '192.0.2.33',
      payload: { token: link, operation: 'confirm-email' },
    });
    expect(confirmation.json().data.status).toBe('setup_required');
    expect((await consume(setup)).json().data.status).toBe('invalid');
    expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({
      passwordHash: hashBefore, passwordSetupPending: true, email: target.email,
    });
    expect((await consume(await queuedToken(target, 'setup'))).json().data.status).toBe('changed');
    await login(target.email);
  });

  it('rejects an expired setup token and allows a fresh admin send', async () => {
    const user = await provisionCustomer(`deadline${domain}`);
    const token = await queuedToken(user, 'setup');
    await prisma.$executeRaw`UPDATE customer_password_tokens
      SET expires_at=now()-interval '1 second', issued_at=now()-interval '2 minutes' WHERE account_id=${user.id}::uuid`;
    expect((await consume(token)).json().data.status).toBe('expired');
    const send = await app.inject({ method: 'POST', url: `/users/${user.id}/reset-password`, headers: bearer(adminToken),
      payload: { expectedVersion: user.version, action: 'resend-setup' } });
    expect(send.statusCode).toBe(200);
    expect(send.json().data).toEqual({ id: user.id, email: user.email });
    expect((await consume(token)).json().data.status).toBe('invalid');
    expect((await consume(await queuedToken(user, 'setup'))).json().data.status).toBe('changed');
  });

  it('keeps existing restricted password sessions compatible with their expiry', async () => {
    const email = `legacy-first-password${domain}`;
    const user = await prisma.user.create({ data: { email, passwordHash: await hash(password),
      mustChangePassword: true, temporaryPasswordExpiresAt: new Date(Date.now() + 60_000), role: 'CUSTOMER' } });
    const a = await login(email), b = await login(email);
    expect((await app.inject({ url: '/auth/session', headers: bearer(a) })).statusCode).toBe(403);
    expect((await app.inject({ url: '/auth/password-session', headers: bearer(a) })).json().data.mustChangePassword).toBe(true);
    await prisma.user.update({ where: { id: user.id }, data: { temporaryPasswordExpiresAt: new Date(Date.now() - 1000) } });
    for (const token of [a,b]) expect((await app.inject({ url: '/auth/password-session', headers: bearer(token) })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/auth/customer-password', headers: bearer(a),
      payload: { current: '', password: newPassword, confirmation: newPassword } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } })).statusCode).toBe(401);
  });

  it('uses a hashed token with a TTL and returns only the session identity', async () => {
    const key = `${namespace}:session:${createHash('sha256').update(adminToken).digest('hex')}`;
    if (redis) {
      expect(await redis.ttl(key)).toBeGreaterThan(0);
      expect(await redis.ttl(key)).toBeLessThanOrEqual(ttlSeconds);
    } else {
      const rows = await prisma.$queryRaw<{ttl: number; token_hash: string}[]>`
        SELECT extract(epoch FROM expires_at-clock_timestamp())::float8 AS ttl,token_hash
        FROM wedding_auth_sessions WHERE namespace=${namespace} AND user_id=${adminId}::uuid
        AND token_hash=${createHash('sha256').update(adminToken).digest('hex')}`;
      expect(rows).toHaveLength(1);
      expect(rows[0]?.ttl).toBeGreaterThan(0);
      expect(rows[0]?.ttl).toBeLessThanOrEqual(ttlSeconds);
      expect(rows[0]?.token_hash).toBe(createHash('sha256').update(adminToken).digest('hex'));
    }
    const session = await app.inject({ url: '/auth/session', headers: bearer(adminToken) });
    expect(session.statusCode).toBe(200);
    expect(session.json()).toEqual({ success: true, data: { id: adminId, email: adminEmail, role: 'ADMIN' } });
    const email = `expired${domain}`;
    await createCustomer(email);
    const token = await login(email);
    const sessionKey = `${namespace}:session:${createHash('sha256').update(token).digest('hex')}`;
    if (redis) await redis.pexpire(sessionKey, 0);
    else await prisma.$executeRaw`UPDATE wedding_auth_sessions SET expires_at=clock_timestamp()-interval '1 second'
      WHERE namespace=${namespace} AND token_hash=${createHash('sha256').update(token).digest('hex')}`;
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

  it('enforces the atomic sliding window for repeated login requests', async () => {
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

  it('queues one admin reset and invalidates existing sessions only when the link is consumed', async () => {
    const email = `reset${domain}`;
    const user = await createCustomer(email);
    const sessions = await Promise.all([login(email), login(email)]);
    const reset = {
      method: 'POST', url: `/users/${user.id}/reset-password`, headers: bearer(adminToken),
      payload: { expectedVersion: user.version, action: 'reset' },
    } as const;
    const responses = await Promise.all([app.inject(reset), app.inject(reset)]);
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 429]);
    expect(responses.find(({ statusCode }) => statusCode === 200)?.json().data).toEqual({ id: user.id, email });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).version).toBe(user.version);
    for (const token of sessions) expect((await app.inject({ url: '/auth/session', headers: bearer(token) })).statusCode).toBe(200);
    const issued = await queuedToken(user, 'reset');
    expect((await consume(issued, newPassword)).json().data.status).toBe('changed');
    for (const token of sessions) expect((await app.inject({ url: '/auth/session', headers: bearer(token) })).statusCode).toBe(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).version).toBe(user.version + 1);
    expect((await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } })).statusCode).toBe(401);
    await login(email, newPassword);
  });

  it('keeps public requests generic and issues a reset only to eligible customers', async () => {
    const customer = await createCustomer(`self-service${domain}`);
    const suspended = await createCustomer(`suspended${domain}`);
    await prisma.user.update({ where: { id: suspended.id }, data: { deletedAt: new Date() } });
    const responses = await Promise.all([customer.email.toUpperCase(), suspended.email, adminEmail, `missing${domain}`].map(email =>
      app.inject({ method: 'POST', url: '/auth/password-email/request', payload: { email } })));
    for (const response of responses) {
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: { status: 'requested' } });
    }
    const rows = await prisma.$queryRaw<{ account_id: string }[]>`
      SELECT account_id FROM customer_password_tokens WHERE purpose='reset'
        AND account_id IN (${customer.id}::uuid, ${suspended.id}::uuid, ${adminId}::uuid)`;
    expect(rows).toEqual([{ account_id: customer.id }]);
    expect((await consume(await queuedToken(customer, 'reset'), newPassword)).json().data.status).toBe('changed');
    await login(customer.email, newPassword);
  });

  it('rejects stale deactivation and revokes sessions after successful deactivation', async () => {
    const email = `disabled${domain}`;
    const user = await createCustomer(email);
    const token = await login(email);
    const request = {
      method: 'PATCH', url: `/users/${user.id}/deactivate`, headers: bearer(adminToken),
    } as const;
    expect((await app.inject({ ...request, payload: { expectedVersion: user.version + 1 } })).statusCode).toBe(409);
    const deactivated = await app.inject({ ...request, payload: { expectedVersion: user.version } });
    expect(deactivated.statusCode).toBe(200);
    expect(deactivated.json()).toMatchObject({ success: true, data: { id: user.id, active: false, version: user.version + 1 } });
    expect((await app.inject({ ...request, payload: { expectedVersion: user.version + 1 } })).statusCode).toBe(409);
    expect((await app.inject({ url: '/auth/session', headers: bearer(token) })).statusCode).toBe(401);
    const attempt = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    expect(attempt.statusCode).toBe(401);

    const directory = await app.inject({ url: '/users', headers: bearer(adminToken) });
    expect(directory.statusCode).toBe(200);
    expect(directory.json().data).toContainEqual({
      id: user.id, email, role: 'CUSTOMER', deletedAt: expect.any(String), version: user.version + 1,
    });
    expect(directory.json().data).not.toContainEqual(expect.objectContaining({ id: adminId }));

    const activate = { ...request, url: `/users/${user.id}/activate` };
    expect((await app.inject({ ...activate, payload: { expectedVersion: user.version } })).statusCode).toBe(409);
    const activated = await app.inject({ ...activate, payload: { expectedVersion: user.version + 1 } });
    expect(activated.statusCode).toBe(200);
    expect(activated.json()).toMatchObject({ success: true, data: { id: user.id, active: true, version: user.version + 2 } });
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
