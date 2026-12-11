import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/app';
import { PrismaClient } from '@/generated/prisma/client';
import { createOrdersRepo, createOrdersUseCases } from '@/modules/orders';
import { createAuthClient } from '@/shared/auth-client';

const admin = { id: '00000000-0000-4000-8000-000000000001', email: 'admin@example.com', role: 'ADMIN' };
const customer = { id: '00000000-0000-4000-8000-000000000002', email: 'customer@example.com', role: 'CUSTOMER' };
const otherCustomer = { id: '00000000-0000-4000-8000-000000000003', email: 'other@example.com', role: 'CUSTOMER' };
const inactiveCustomer = { id: '00000000-0000-4000-8000-000000000004', email: 'inactive@example.com', role: 'CUSTOMER' };
const adminHeaders = { authorization: `Bearer ${'A'.repeat(43)}`, 'x-request-id': 'order-test' };
const customerHeaders = { authorization: `Bearer ${'C'.repeat(43)}` };
const internalToken = 'S'.repeat(43);
const accounts = [
  { ...customer, deletedAt: null, version: 1 },
  { ...otherCustomer, deletedAt: null, version: 1 },
  { ...inactiveCustomer, deletedAt: '2026-11-21T00:00:00.000Z', version: 2 },
];

let db: PGlite | undefined;
let socket: PGLiteSocketServer | undefined;
let prisma: PrismaClient;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  db = await PGlite.create();
  await db.exec(await readFile('prisma/migrations/20261121133000_create_orders/migration.sql', 'utf8'));
  await db.exec(await readFile('prisma/migrations/20261122210000_theme_availability/migration.sql', 'utf8'));
  await db.exec(await readFile('prisma/migrations/20261122213000_default_new_themes_inactive/migration.sql', 'utf8'));
  await db.exec(await readFile('prisma/migrations/20261212001000_notification_relay/migration.sql','utf8'));
  await db.exec("INSERT INTO \"ThemeAvailability\" (\"themeId\") VALUES ('floral'), ('classic')");
  socket = new PGLiteSocketServer({ db, port: 0 });
  await socket.start();
  prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: `postgresql://postgres:postgres@${socket.getServerConn()}/postgres`, max: 1 }),
  });
  const auth = createAuthClient('http://auth-service:4001');
  app = createApp({
    checkReadiness: async () => {},
    orders: createOrdersUseCases(createOrdersRepo(prisma), auth),
    auth,
    internalToken,
  }, false);
}, 15_000);

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: URL, options: RequestInit) => {
    const authorization = new Headers(options.headers).get('authorization');
    const user = authorization === adminHeaders.authorization ? admin
      : authorization === customerHeaders.authorization ? customer
      : undefined;

    if (!user) return new Response(null, { status: 401 });
    if (url.pathname === '/auth/session') return Response.json({ success: true, data: user });
    if (url.pathname === '/users' && user === admin) {
      return Response.json({ success: true, data: accounts });
    }
    return new Response(null, { status: 404 });
  }));
  await prisma.$executeRaw`DELETE FROM notification_relay_outbox`;
  await prisma.order.deleteMany();
  await prisma.themeAvailability.deleteMany({ where: { themeId: 'future-theme' } });
  await prisma.themeAvailability.updateMany({ data: { active: true, version: 1 } });
});

afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
  await socket?.stop();
  await db?.close();
});

function assign(customerId = customer.id, themeId = 'floral') {
  return app.inject({ method: 'POST', url: '/admin/orders', headers: adminHeaders, payload: { customerId, themeId } });
}

function sync(id: string, status: 'LIVE' | 'EXPIRED', expectedVersion: number) {
  return app.inject({
    method: 'PATCH',
    url: `/internal/orders/${id}/status`,
    headers: { authorization: `Bearer ${internalToken}` },
    payload: { status, expectedVersion },
  });
}

async function createOrder() {
  const response = await assign();
  expect(response.statusCode).toBe(201);
  return (await prisma.order.findFirstOrThrow()).id;
}

describe('order lifecycle', () => {
  it('creates assignments, publishes them out of the pending list, and archives expired orders', async () => {
    const id = await createOrder();
    const notices=await prisma.$queryRaw<{kind:string;order_id:string}[]>`SELECT kind,order_id FROM notification_relay_outbox WHERE order_id=${id}::uuid`;
    expect(notices).toEqual([{kind:'invitation.assigned',order_id:id}]);
    const pending = () => app.inject({ url: '/admin/orders/pending', headers: adminHeaders });
    const history = () => app.inject({ url: '/orders/history', headers: customerHeaders });

    expect((await pending()).json()).toMatchObject({
      success: true, data: [{ id, status: 'ASSIGNED', version: 1 }],
    });
    expect((await history()).json()).toEqual({ success: true, data: [] });

    const published = await sync(id, 'LIVE', 1);
    expect(published.statusCode).toBe(200);
    expect(published.json()).toMatchObject({ data: { id, status: 'LIVE', version: 2 } });
    const statusUrl = `/internal/orders/${id}/status`;
    expect((await app.inject({ url: statusUrl, headers: adminHeaders })).statusCode).toBe(401);
    const current = await app.inject({ url: statusUrl, headers: { authorization: `Bearer ${internalToken}` } });
    expect(current.statusCode).toBe(200);
    expect(current.json()).toEqual(published.json());
    expect((await pending()).json()).toEqual({ success: true, data: [] });

    const expired = await sync(id, 'EXPIRED', 2);
    expect(expired.statusCode).toBe(200);
    expect(expired.json()).toMatchObject({ data: { id, status: 'EXPIRED', version: 3 } });
    expect((await history()).json()).toMatchObject({ data: [{ id, status: 'EXPIRED', version: 3 }] });
  });

  it('rejects skipped, repeated and reversed transitions even with the current version', async () => {
    const id = await createOrder();
    expect((await sync(id, 'EXPIRED', 1)).statusCode).toBe(409);
    expect((await sync(id, 'LIVE', 1)).statusCode).toBe(200);
    expect((await sync(id, 'LIVE', 2)).statusCode).toBe(409);
    expect((await sync(id, 'EXPIRED', 2)).statusCode).toBe(200);
    expect((await sync(id, 'LIVE', 3)).statusCode).toBe(409);
    expect((await sync(id, 'EXPIRED', 3)).statusCode).toBe(409);
    expect(await prisma.order.findUnique({ where: { id } })).toMatchObject({ status: 'EXPIRED', version: 3 });
  });

  it('allows only one update per version and preserves a LIVE order when expiration uses a stale version', async () => {
    const id = await createOrder();
    expect((await sync(id, 'LIVE', 2)).statusCode).toBe(409);

    const attempts = await Promise.all([sync(id, 'LIVE', 1), sync(id, 'LIVE', 1)]);
    expect(attempts.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);

    const stale = await sync(id, 'EXPIRED', 1);
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ success: false, error: { code: 'ORDER_CONFLICT' } });
    expect(await prisma.order.findUnique({ where: { id } })).toMatchObject({ status: 'LIVE', version: 2 });
    expect((await sync(id, 'EXPIRED', 2)).statusCode).toBe(200);
  });

  it('requires an integer version and a service credential for status sync', async () => {
    const id = await createOrder();
    const url = `/internal/orders/${id}/status`;
    expect((await app.inject({
      method: 'PATCH', url, headers: adminHeaders, payload: { status: 'LIVE', expectedVersion: 1 },
    })).statusCode).toBe(401);

    for (const payload of [{ status: 'LIVE' }, { status: 'LIVE', expectedVersion: '1' }]) {
      expect((await app.inject({
        method: 'PATCH', url, headers: { authorization: `Bearer ${internalToken}` }, payload,
      })).statusCode).toBe(400);
    }
    expect(await prisma.order.findUnique({ where: { id } })).toMatchObject({ status: 'ASSIGNED', version: 1 });
  });
});

describe('order access and monitoring', () => {
  it('rejects assignment to inactive or missing customers and retired themes', async () => {
    expect((await assign(inactiveCustomer.id)).statusCode).toBe(404);
    expect((await assign(admin.id)).statusCode).toBe(404);
    expect((await assign(customer.id, 'retired')).statusCode).toBe(400);
    expect(await prisma.order.count()).toBe(0);
    expect(fetch).toHaveBeenCalledWith(new URL('http://auth-service:4001/users'), expect.objectContaining({
      headers: adminHeaders,
    }));
  });

  it('uses the authenticated customer ID for both order lists and supports independent orders', async () => {
    const id = await createOrder();
    expect((await assign()).statusCode).toBe(201);
    expect((await assign(otherCustomer.id, 'classic')).statusCode).toBe(201);
    expect((await sync(id, 'LIVE', 1)).statusCode).toBe(200);
    expect((await sync(id, 'EXPIRED', 2)).statusCode).toBe(200);

    const list = await app.inject({ url: '/orders', headers: customerHeaders });
    expect(list.statusCode).toBe(200);
    const expected = await prisma.order.findMany({
      where: { customerId: customer.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    expect(expected).toHaveLength(2);
    expect(list.json()).toEqual({ success: true, data: JSON.parse(JSON.stringify(expected)) });
    const history = await app.inject({ url: '/orders/history', headers: customerHeaders });
    expect(history.json()).toMatchObject({ data: [{ id, customerId: customer.id, status: 'EXPIRED' }] });
    expect((await app.inject({ url: `/orders?customerId=${otherCustomer.id}`, headers: customerHeaders })).statusCode).toBe(400);
  });

  it('exposes read-only monitoring to admins, including customers with no orders', async () => {
    const expiredId = await createOrder();
    expect((await sync(expiredId, 'LIVE', 1)).statusCode).toBe(200);
    expect((await sync(expiredId, 'EXPIRED', 2)).statusCode).toBe(200);
    expect((await assign()).statusCode).toBe(201);

    expect((await app.inject('/admin/monitoring')).statusCode).toBe(401);
    expect((await app.inject({ url: '/admin/monitoring', headers: customerHeaders })).statusCode).toBe(403);
    expect((await app.inject({
      method: 'POST', url: '/admin/orders', headers: customerHeaders,
      payload: { customerId: customer.id, themeId: 'floral' },
    })).statusCode).toBe(403);
    expect((await app.inject({ url: '/orders', headers: adminHeaders })).statusCode).toBe(403);

    const response = await app.inject({ url: '/admin/monitoring', headers: adminHeaders });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      success: true,
      data: {
        customers: [
          { id: customer.id, active: true },
          { id: otherCustomer.id, active: true },
          { id: inactiveCustomer.id, active: false },
        ],
        activeOrders: [{ customerId: customer.id, status: 'ASSIGNED' }],
        expiredOrders: [{ id: expiredId, customerId: customer.id, status: 'EXPIRED' }],
        invitationStatuses: expect.arrayContaining([{ orderId: expiredId, status: 'EXPIRED' }]),
      },
    });
  });

  it('fails closed when the account directory endpoint is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: URL) => url.pathname === '/auth/session'
      ? Response.json({ success: true, data: admin })
      : new Response(null, { status: 404 })));

    expect((await assign()).statusCode).toBe(503);
    expect((await app.inject({ url: '/admin/monitoring', headers: adminHeaders })).statusCode).toBe(503);
    expect(await prisma.order.count()).toBe(0);
  });
});

describe('theme availability guards', () => {
  function change(themeId: string, active: boolean, expectedVersion: number,
    headers: { authorization: string; 'x-request-id'?: string } = adminHeaders) {
    return app.inject({
      method: 'PATCH', url: `/admin/themes/${themeId}/availability`, headers,
      payload: { expectedVersion, active },
    });
  }

  it('requires admin access and protects the internal availability API', async () => {
    expect((await app.inject('/admin/themes')).statusCode).toBe(401);
    expect((await app.inject({ url: '/admin/themes', headers: customerHeaders })).statusCode).toBe(403);
    expect((await change('floral', false, 1, customerHeaders)).statusCode).toBe(403);
    expect((await app.inject('/internal/themes/availability')).statusCode).toBe(401);
    const authorized = await app.inject({
      url: '/internal/themes/availability', headers: { authorization: `Bearer ${internalToken}` },
    });
    expect(authorized.statusCode).toBe(200);
    expect(authorized.json().data).toEqual(expect.arrayContaining([
      expect.objectContaining({ themeId: 'floral', active: true, draftCount: 0, liveCount: 0 }),
    ]));
  });

  it('lists all database-registered themes without a separate environment allowlist', async () => {
    const res = await app.inject({ url: '/admin/themes', headers: adminHeaders });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.map((theme: { themeId: string }) => theme.themeId)).toEqual([
      'azura', 'botanical', 'classic', 'floral', 'ivory-studio', 'nocturne', 'puspa-jawa', 'velvet-rose',
    ]);
  });

  it('registers future themes as inactive until explicitly enabled by admin', async () => {
    const themeId = 'future-theme';
    const created = await prisma.themeAvailability.create({ data: { themeId } });
    expect(created).toMatchObject({ themeId, active: false, version: 1 });

    const availability = await app.inject({
      url: '/internal/themes/availability',
      headers: { authorization: `Bearer ${internalToken}` },
    });
    expect(availability.statusCode).toBe(200);
    expect(availability.json().data).toEqual(expect.arrayContaining([
      expect.objectContaining({ themeId, active: false, draftCount: 0, liveCount: 0 }),
    ]));

    expect((await assign(customer.id, themeId)).statusCode).toBe(409);
    expect((await change(themeId, true, 1)).statusCode).toBe(200);
    expect((await assign(customer.id, themeId)).statusCode).toBe(201);
  });

  it('rejects assignment to disabled themes and stale status versions', async () => {
    const disabled = await change('floral', false, 1);
    expect(disabled.statusCode).toBe(200);
    expect(disabled.json().data).toMatchObject({ active: false, version: 2 });
    expect((await assign()).statusCode).toBe(409);
    expect((await change('floral', true, 1)).statusCode).toBe(409);
    expect((await change('floral', true, 2)).statusCode).toBe(200);
    expect((await assign()).statusCode).toBe(201);
  });

  it('blocks deactivation while the theme has draft or live orders', async () => {
    const id = await createOrder();
    const blocked = await change('floral', false, 1);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toMatchObject({ error: { code: 'THEME_IN_USE' } });
    const statuses = await app.inject({ url: '/admin/themes', headers: adminHeaders });
    expect(statuses.json().data).toEqual(expect.arrayContaining([
      expect.objectContaining({ themeId: 'floral', draftCount: 1, liveCount: 0 }),
    ]));
    expect((await sync(id, 'LIVE', 1)).statusCode).toBe(200);
    expect((await change('floral', false, 1)).statusCode).toBe(409);
    expect((await sync(id, 'EXPIRED', 2)).statusCode).toBe(200);
    expect((await change('floral', false, 1)).statusCode).toBe(200);
  });

  it('serializes concurrent assignment and deactivation', async () => {
    const results = await Promise.all([assign(), change('floral', false, 1)]);
    expect(results.map((result) => result.statusCode).sort()).toEqual([201, 409]);
    const theme = await prisma.themeAvailability.findUniqueOrThrow({ where: { themeId: 'floral' } });
    const inUse = await prisma.order.count({ where: { themeId: 'floral', status: { in: ['ASSIGNED', 'LIVE'] } } });
    expect(theme.active || inUse === 0).toBe(true);
  });
});
