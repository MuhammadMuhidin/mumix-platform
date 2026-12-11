import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/app';
import { PrismaClient } from '@/generated/prisma/client';
import { createInvitationsRepo, createInvitationsUseCases, createOrderSync } from '@/modules/invitations';
import { createMusicRepo, createMusicUseCases } from '@/modules/music';
import { createInvitationRedis } from '@/shared/redis';
import { createInvitationPostgresState } from '@/shared/postgres-state';
import { createAuthClient, createOrderClient } from '@/shared/service-client';

const admin = { id: '00000000-0000-4000-8000-000000000001', email: 'admin@example.com', role: 'ADMIN' };
const customer = { id: '00000000-0000-4000-8000-000000000002', email: 'customer@example.com', role: 'CUSTOMER' };
const other = { id: '00000000-0000-4000-8000-000000000003', email: 'other@example.com', role: 'CUSTOMER' };
const adminHeaders = { authorization: `Bearer ${'A'.repeat(43)}` };
const customerHeaders = { authorization: `Bearer ${'C'.repeat(43)}`, 'x-request-id': 'test-publication' };
const otherHeaders = { authorization: `Bearer ${'O'.repeat(43)}` };
const syncToken = 'S'.repeat(43);
const orderId = '00000000-0000-4000-8000-000000000004';
const anotherOrderId = '00000000-0000-4000-8000-000000000005';
const orderPath = `/orders/${orderId}/invitation`;
const expirePath = `/admin/invitations/${orderId}/expire`;
const slug = 'ani-dan-budi';
const content = {
  bride: 'Ani', groom: 'Budi',
  family: { brideFather: 'A', brideMother: 'B', groomFather: 'C', groomMother: 'D', brideChildOrder: '', groomChildOrder: '' },
  events: [{ title: 'Resepsi', date: '2027-01-01', time: '10:00', venue: 'Gedung', address: 'Bogor' }],
  story: '', gift: { bank: '', account: '', holder: '' }, media: [],
};

function assignment(id = orderId) {
  return {
    id, status: 'ASSIGNED', version: 1, themeId: 'floral', customerId: customer.id,
    createdAt: '2026-11-21T00:00:00.000Z', updatedAt: '2026-11-21T00:00:00.000Z',
  };
}

let db: PGlite;
let socket: PGLiteSocketServer;
let app: ReturnType<typeof createApp>;
let prisma: PrismaClient;
let sync: ReturnType<typeof createOrderSync>;
let order: ReturnType<typeof assignment>;
let orderOffline: boolean;
let loseResponse: boolean;
let musicFailure: { status: number; code: string } | undefined;

const redisData = new Map<string, string>();
const mockRedis = {
  get: vi.fn(async (key: string) => redisData.get(key) ?? null),
  set: vi.fn(async (key: string, value: string) => { redisData.set(key, value); return 'OK' as const; }),
  del: vi.fn(async (key: string) => Number(redisData.delete(key))),
  eval: vi.fn(async () => 1),
};

const syncCalls: { status: string; expectedVersion: number; requestId: string | null }[] = [];

beforeAll(async () => {
  db = await PGlite.create();
  await db.exec(await readFile('prisma/migrations/20261121150000_create_invitations/migration.sql', 'utf8'));
  for (const migration of ['20261122160000_theme_presentations', '20261122210000_theme_pricing_version', '20261203090000_music_library', '20261209070000_discard_rejected_music', '20261212001000_notification_relay', '20261212002000_postgres_guest_limits']) {
    await db.exec(await readFile(`prisma/migrations/${migration}/migration.sql`, 'utf8'));
  }
  socket = new PGLiteSocketServer({ db, port: 0, maxConnections: 4 });
  await socket.start();
  prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: `postgresql://postgres:postgres@${socket.getServerConn()}/postgres`, max: 1,
    }),
  });

  const orders = createOrderClient('http://order-service:4002', syncToken);
  const redis = createInvitationRedis(mockRedis);
  sync = createOrderSync(prisma, orders, vi.fn());
  app = createApp(async () => {}, false, {
    invitations: createInvitationsUseCases(createInvitationsRepo(prisma), orders, redis, sync),
    auth: createAuthClient('http://auth-service:4001'),
    mediaDeliveryToken: syncToken,
    music: createMusicUseCases(createMusicRepo(prisma), orders, 'http://media-service:4004', syncToken),
  });
}, 15_000);

beforeEach(async () => {
  await prisma.$executeRaw`DELETE FROM notification_relay_outbox`;
  await prisma.$executeRaw`DELETE FROM wedding_guest_windows`;
  await prisma.orderStatusEvent.deleteMany();
  await prisma.guestWish.deleteMany();
  await prisma.guestRsvp.deleteMany();
  await prisma.invitation.deleteMany();
  await prisma.themePresentation.updateMany({ data: { demoMusicId: null } });
  await prisma.musicTrack.deleteMany();
  vi.clearAllMocks();
  redisData.clear();
  syncCalls.length = 0;
  order = assignment();
  orderOffline = false;
  loseResponse = false;
  musicFailure = undefined;

  vi.stubGlobal('fetch', async (url: URL, options: RequestInit) => {
    const headers = new Headers(options.headers);
    const token = headers.get('authorization');
    const user = token === customerHeaders.authorization ? customer
      : token === adminHeaders.authorization ? admin
        : token === otherHeaders.authorization ? other : undefined;
    if (url.pathname === '/auth/session') {
      return user ? Response.json({ success: true, data: user }) : new Response(null, { status: 401 });
    }
    if (url.pathname === '/internal/themes/availability' && token === `Bearer ${syncToken}`) {
      return Response.json({ success: true, data: [{ themeId: 'botanical', active: true, version: 1, draftCount: 0, liveCount: 0 }] });
    }
    if (url.pathname.startsWith('/internal/music/') && options.method === 'PUT' && token === `Bearer ${syncToken}`) {
      if (musicFailure) return Response.json({ success: false, error: { code: musicFailure.code, message: 'fixture' } }, { status: musicFailure.status });
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/orders') {
      return Response.json({ success: true, data: user === customer ? [order, assignment(anotherOrderId)] : [] });
    }
    if (token !== `Bearer ${syncToken}` || url.pathname !== `/internal/orders/${orderId}/status`) {
      return new Response(null, { status: 401 });
    }
    if (orderOffline) return new Response(null, { status: 503 });
    if (options.method === 'PATCH') {
      const body = JSON.parse(String(options.body)) as { status: string; expectedVersion: number };
      syncCalls.push({ ...body, requestId: headers.get('x-request-id') });
      if (order.version !== body.expectedVersion) return new Response(null, { status: 409 });
      order = { ...order, status: body.status, version: order.version + 1 };
      if (loseResponse) throw new Error('Connection closed after commit');
    }
    return Response.json({ success: true, data: order });
  });
});

afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
  await socket?.stop();
  await db?.close();
});

function save(expectedVersion = 0, selectedSlug = slug, id = orderId, draftContent: object = content, musicId?: string | null) {
  return app.inject({
    method: 'PUT', url: `/orders/${id}/invitation`, headers: customerHeaders,
    payload: { expectedVersion, slug: selectedSlug, content: draftContent, musicId },
  });
}

function publish(expectedVersion = 1) {
  return app.inject({
    method: 'POST', url: `${orderPath}/publish`, headers: { ...customerHeaders, 'x-media-publication-token': syncToken }, payload: { expectedVersion },
  });
}

function expire(expectedVersion: number, headers = adminHeaders) {
  return app.inject({ method: 'POST', url: expirePath, headers, payload: { expectedVersion } });
}

function wish(payload = { name: 'Tamu', message: 'Selamat!' }) {
  return app.inject({ method: 'POST', url: `/${slug}/wishes`, payload });
}

async function makeLive() {
  expect((await save()).statusCode).toBe(201);
  expect((await publish()).statusCode).toBe(200);
}

describe('invitation lifecycle', () => {
  it('enforces ownership, slug constraints and atomic version checks', async () => {
    const options = { method: 'PUT' as const, url: orderPath, payload: { expectedVersion: 0, slug, content } };
    expect((await app.inject(options)).statusCode).toBe(401);
    expect((await app.inject({ ...options, headers: adminHeaders })).statusCode).toBe(403);
    expect((await app.inject({ ...options, headers: otherHeaders })).statusCode).toBe(404);
    for (const reserved of ['admin', 'collections', '404', 'robots.txt']) {
      expect((await save(0, reserved)).json()).toMatchObject({ error: { code: 'RESERVED_SLUG' } });
    }
    expect((await save(0, 'Ani--Budi')).json()).toMatchObject({ error: { code: 'INVALID_SLUG' } });

    const results = await Promise.all([save(), save(0, slug, anotherOrderId)]);
    expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
    expect(results.find(({ statusCode }) => statusCode === 409)?.json()).toMatchObject({ error: { code: 'SLUG_TAKEN' } });
    const winner = await prisma.invitation.findUniqueOrThrow({ where: { slug } });
    const loserOrderId = winner.orderId === orderId ? anotherOrderId : orderId;
    expect((await save(0, 'another-slug', winner.orderId)).statusCode).toBe(409);
    expect((await app.inject(`/${slug}`)).statusCode).toBe(404);
    expect((await wish()).statusCode).toBe(404);
    expect((await save(0, 'another-slug', loserOrderId)).statusCode).toBe(201);
    expect((await save(1, slug, loserOrderId)).json()).toMatchObject({ error: { code: 'SLUG_TAKEN' } });
  });

  it('persists and publishes thirteen photos and one video, rejecting excess gallery or video slots', async () => {
    const photos = Array.from({ length: 14 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`, kind: 'PHOTO' as const,
    }));
    const video = { id: '00000000-0000-4000-8000-000000000200', kind: 'VIDEO' as const };
    const secondVideo = { id: '00000000-0000-4000-8000-000000000201', kind: 'VIDEO' as const };
    const roles = { coverPhoto: photos[0]?.id, groomPhoto: photos[1]?.id, bridePhoto: photos[2]?.id };
    expect((await save(0, slug, orderId, { ...content, ...roles, media: photos })).statusCode).toBe(400);
    expect((await save(0, slug, orderId, { ...content, ...roles, media: [...photos.slice(0, 12), video, secondVideo] })).statusCode).toBe(400);
    expect((await save(0, slug, orderId, { ...content, media: photos.slice(0, 11) })).statusCode).toBe(400);
    const expanded = { ...content, ...roles, media: [...photos.slice(0, 13), video] };
    expect((await save(0, slug, orderId, expanded)).statusCode).toBe(201);
    expect((await publish()).statusCode).toBe(200);
    expect((await app.inject(`/${slug}`)).json()).toMatchObject({ data: { content: expanded } });
  });

  it('publishes a single event when the optional second event is cleared', async () => {
    const blank = { title: '', date: '', time: '', venue: '', address: '', mapsUrl: '' };
    const partial = { ...blank, title: 'Akad' };
    expect((await save(0, slug, orderId, { ...content, events: [...content.events, partial] })).statusCode).toBe(201);
    expect((await publish()).statusCode).toBe(400);
    const cleared = { ...blank, title: '  ', venue: ' ', address: ' ', mapsUrl: ' ' };
    const updated = await save(1, slug, orderId, { ...content, events: [...content.events, cleared] });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ data: { content: { events: content.events } } });
    expect((await publish(2)).statusCode).toBe(200);
    expect((await app.inject(`/${slug}`)).json()).toMatchObject({ data: { content: { events: content.events } } });
  });

  it('requires content, publishes with the order version, and shares one cache across personalized URLs', async () => {
    expect((await save(0, slug, orderId, { ...content, unexpected: true })).statusCode).toBe(400);
    expect((await save(0, slug, orderId, { ...content, events: [{ ...content.events[0], mapsUrl: 'https://evil.test/maps' }] })).statusCode).toBe(400);
    expect((await save(0, slug, orderId, { ...content, bride: '' })).statusCode).toBe(201);
    expect((await publish()).statusCode).toBe(400);
    expect((await save(1)).statusCode).toBe(200);
    expect((await publish(1)).statusCode).toBe(409);

    const published = await publish(2);
    expect(published.json()).toMatchObject({ data: { status: 'LIVE', version: 3 }, meta: { orderSynced: true } });
    expect(syncCalls).toEqual([{ status: 'LIVE', expectedVersion: 1, requestId: 'test-publication' }]);
    const url = `/${slug}`;
    const first = await app.inject(`${url}?to=Andi&utm_source=whatsapp`);
    const second = await app.inject(`${url}?to=Rina`);
    expect(first.json()).toEqual(second.json());
    expect(first.json().data).toMatchObject({ slug, content, themeId: 'floral' });
    expect(first.json().data).not.toHaveProperty('orderId');
    expect(first.json().data).not.toHaveProperty('to');
    expect(mockRedis.set.mock.calls.map(([key]) => key)).toEqual([`inv:${slug}`]);
    expect((await save(3, 'new-slug')).json()).toMatchObject({ error: { code: 'INVITATION_LOCKED' } });
    expect((await save(3, slug, orderId, {})).statusCode).toBe(400);
    expect((await save(3, slug, orderId, { ...content, story: 'Updated' })).statusCode).toBe(409);
    expect(mockRedis.del).toHaveBeenCalledWith(`inv:${slug}`);
    expect((await app.inject(url)).json()).toMatchObject({ data: { content, version: 3 } });
  });

  it('rejects content changes after publication', async () => {
    expect((await save()).statusCode).toBe(201);
    expect((await app.inject({ method: 'POST', url: `${orderPath}/publish`, headers: customerHeaders, payload: { expectedVersion: 1 } })).statusCode).toBe(403);
    expect((await publish()).statusCode).toBe(200);
    const response = await save(2, slug, orderId, { ...content, bride: 'Changed' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: { code: 'INVITATION_LOCKED' } });
    expect((await app.inject(`/${slug}`)).json()).toMatchObject({ data: { content } });
  });

  it('exposes publication and expiration timestamps only to admin monitoring', async () => {
    await makeLive();
    const url = `/admin/invitations/${orderId}`;
    expect((await app.inject({ url, headers: customerHeaders })).statusCode).toBe(403);
    const live = await app.inject({ url, headers: adminHeaders });
    expect(live.statusCode).toBe(200);
    const data = live.json().data;
    expect(data).toMatchObject({ status: 'LIVE', publishedAt: expect.any(String), expiredAt: null });
    const queued=await prisma.$queryRaw<{kind:string;status:string}[]>`SELECT kind,status FROM notification_relay_outbox WHERE order_id=${orderId}::uuid ORDER BY kind`;
    expect(queued).toEqual(['invitation.published','invitation.reminder-1','invitation.reminder-7'].map(kind=>({kind,status:'queued'})));
    expect((await expire(2)).statusCode).toBe(200);
    const ended = await app.inject({ url, headers: adminHeaders });
    expect(ended.statusCode).toBe(200);
    expect(ended.json().data).toMatchObject({ status: 'EXPIRED', publishedAt: data.publishedAt, expiredAt: expect.any(String) });
    const afterExpiry=await prisma.$queryRaw<{kind:string;status:string}[]>`SELECT kind,status FROM notification_relay_outbox WHERE order_id=${orderId}::uuid ORDER BY kind`;
    expect(afterExpiry).toEqual([{kind:'invitation.expired',status:'queued'},...['invitation.published','invitation.reminder-1','invitation.reminder-7'].map(kind=>({kind,status:'expired'}))]);
  });

  it('locks public and customer mutations after expiration even when Redis is stale', async () => {
    await makeLive();
    await app.inject(`/${slug}`);
    expect((await expire(2, customerHeaders)).statusCode).toBe(403);
    expect((await expire(1)).statusCode).toBe(409);
    mockRedis.del.mockRejectedValueOnce(new Error('Redis offline'));
    const expired = await expire(2);
    expect(expired.json()).toMatchObject({ data: { status: 'EXPIRED', version: 3 }, meta: { orderSynced: true } });
    expect(order.status).toBe('EXPIRED');
    expect(redisData.has(`inv:${slug}`)).toBe(true);
    expect((await app.inject(`/${slug}?to=Rina`)).statusCode).toBe(410);
    expect((await app.inject(`/${slug}/wishes`)).statusCode).toBe(410);
    expect((await wish()).statusCode).toBe(410);
    expect((await app.inject({
      method: 'POST', url: `/${slug}/rsvp`, payload: { name: 'Rina', attendance: 'HADIR', guestCount: 1 },
    })).statusCode).toBe(410);
    expect((await save(3)).statusCode).toBe(410);
    expect((await publish(3)).statusCode).toBe(410);
    expect((await expire(3)).statusCode).toBe(410);
  });

  it('recovers publication after its response is lost and delivers later expiration in order', async () => {
    expect((await save()).statusCode).toBe(201);
    loseResponse = true;
    expect((await publish()).statusCode).toBe(202);
    expect(order.status).toBe('LIVE');
    orderOffline = true;
    expect((await expire(2)).statusCode).toBe(202);
    expect(await prisma.orderStatusEvent.count()).toBe(2);
    expect((await app.inject(`/${slug}`)).statusCode).toBe(410);

    loseResponse = false;
    orderOffline = false;
    await prisma.orderStatusEvent.updateMany({ data: { nextAttemptAt: new Date(0) } });
    const stop = sync.start();
    try {
      await vi.waitFor(async () => expect(await prisma.orderStatusEvent.count()).toBe(0), { timeout: 4000 });
    } finally {
      await stop();
    }
    expect(syncCalls.map(({ status, expectedVersion }) => [status, expectedVersion])).toEqual([
      ['LIVE', 1], ['LIVE', 1], ['EXPIRED', 2],
    ]);
    expect(order.status).toBe('EXPIRED');
  });
});

describe('PostgreSQL guest state candidate', () => {
  it('limits five submissions per kind, slug and IP, expires and denies on DB failure', async () => {
    const state=createInvitationPostgresState(prisma);
    for(let i=0;i<5;i++) expect(await state.allow('wish',slug,'192.0.2.1')).toBe(true);
    expect(await state.allow('wish',slug,'192.0.2.1')).toBe(false);
    expect(await state.allow('rsvp',slug,'192.0.2.1')).toBe(true);
    expect(await state.allow('wish',slug,'192.0.2.2')).toBe(true);
    expect(await state.allow('wish','different-slug','192.0.2.1')).toBe(true);
    const rows=await prisma.$queryRaw<{key:string; size:number}[]>`
      SELECT key,cardinality(attempts) AS size FROM wedding_guest_windows`;
    expect(rows.every(row=>/^[0-9a-f]{64}$/.test(row.key)&&row.size<=5)).toBe(true);
    expect(await state.get(slug)).toBeUndefined();
    await prisma.$executeRaw`UPDATE wedding_guest_windows
      SET attempts=ARRAY[clock_timestamp()-interval '61 seconds'], expires_at=clock_timestamp()-interval '1 second'`;
    expect(await state.allow('wish',slug,'192.0.2.1')).toBe(true);
    const query=vi.spyOn(prisma,'$queryRaw').mockRejectedValueOnce(new Error('Database unavailable'));
    try { expect(await state.allow('wish',slug,'192.0.2.1')).toBe(false); }
    finally { query.mockRestore(); }
  });
});

describe('guest submissions', () => {
  it('validates, sanitizes and persists wishes and RSVP with restricted reads', async () => {
    await makeLive();
    const spam = await app.inject({
      method: 'POST', url: `/${slug}/wishes`, payload: { name: 'Bot', message: 'Spam', website: 'trap' },
    });
    expect(spam.statusCode).toBe(400);
    expect(mockRedis.eval).not.toHaveBeenCalled();

    const wished = await wish({ name: '<b>Rina</b>', message: '<script>bad()</script><b>Selamat!</b>' });
    expect(wished.statusCode).toBe(201);
    expect(wished.json()).toMatchObject({ data: { name: 'Rina', message: 'Selamat!' } });
    const payload = { name: '<b>Rina</b>', attendance: 'HADIR', guestCount: 2 };
    expect((await app.inject({ method: 'POST', url: `/${slug}/rsvp`, payload })).statusCode).toBe(201);
    expect((await app.inject({
      method: 'POST', url: `/${slug}/rsvp`, payload: { ...payload, attendance: 'TIDAK_HADIR' },
    })).statusCode).toBe(400);

    const book = await app.inject(`/${slug}/wishes?limit=1`);
    expect(book.json()).toMatchObject({ data: { wishes: [{ name: 'Rina' }], attendance: { attending: 2, declined: 0 } } });
    const dashboard = await app.inject({ url: `${orderPath}/responses`, headers: customerHeaders });
    expect(dashboard.json()).toMatchObject({ data: { rsvps: [{ name: 'Rina', guestCount: 2 }] } });
    const counts = await app.inject({ url: `${orderPath}/response-counts`, headers: customerHeaders });
    expect(counts.json()).toMatchObject({ data: { wishes: 1, rsvps: 1 } });
    expect((await app.inject({ url: `${orderPath}/response-counts`, headers: otherHeaders })).statusCode).toBe(404);
    expect((await app.inject({ url: `${orderPath}/responses`, headers: otherHeaders })).statusCode).toBe(404);
  });

  it('fails closed for guest writes but keeps public reads available', async () => {
    await makeLive();
    mockRedis.eval.mockResolvedValueOnce(0);
    expect((await wish()).statusCode).toBe(429);
    expect(mockRedis.eval).toHaveBeenCalledWith(expect.any(String), 1, `limit:inv:wish:${slug}:127.0.0.1`,
      60_000, 5, expect.any(String));
    mockRedis.eval.mockRejectedValueOnce(new Error('Redis offline'));
    expect((await wish()).statusCode).toBe(429);
    mockRedis.get.mockRejectedValueOnce(new Error('Redis offline'));
    expect((await app.inject(`/${slug}`)).statusCode).toBe(200);
  });
});

describe('music catalog', () => {
  const track = '00000000-0000-4000-8000-000000000301';
  const adminTrackUrl = `/admin/music/${track}`;
  const liveUrl = `/music/live/${slug}/${track}`;
  const reviewUrl = `/music/review/${orderId}/${track}`;

  async function activeTrack() {
    await prisma.musicTrack.create({ data: { id: track, title: 'Piano', license: 'Fixture', uploadHash: 'a'.repeat(64), status: 'ACTIVE' } });
  }

  function setTrack(status: 'ACTIVE' | 'ARCHIVED' | 'BLOCKED') {
    return app.inject({ method: 'PATCH', url: adminTrackUrl, headers: adminHeaders, payload: { status } });
  }

  it('restricts upload to admin and makes replay of the same upload safe', async () => {
    const upload = (headers: { authorization: string }, bytes = 'test bytes') => app.inject({
      method: 'PUT', url: adminTrackUrl,
      headers: { ...headers, 'content-type': 'audio/mpeg', 'x-music-title': 'Piano', 'x-music-license': 'Fixture' },
      payload: Buffer.from(bytes),
    });
    expect((await upload(customerHeaders)).statusCode).toBe(403);
    expect((await upload(adminHeaders)).json()).toMatchObject({ data: { id: track, status: 'DRAFT' } });
    expect((await app.inject({ url: `/music/catalog/${track}`, headers: customerHeaders })).statusCode).toBe(404);
    expect((await setTrack('ACTIVE')).statusCode).toBe(200);
    expect((await upload(adminHeaders)).json()).toMatchObject({ data: { id: track, status: 'ACTIVE' } });
    expect((await upload(adminHeaders, 'different bytes')).statusCode).toBe(409);
  });

  function uploadFixture() {
    return app.inject({
      method: 'PUT', url: adminTrackUrl,
      headers: { ...adminHeaders, 'content-type': 'audio/mpeg', 'x-music-title': 'Piano', 'x-music-license': 'Fixture' },
      payload: Buffer.from('test bytes'),
    });
  }

  it.each(['MUSIC_FORMAT', 'MUSIC_DURATION', 'MUSIC_DECODE', 'INVALID_MEDIA', 'INVALID_MUSIC'])(
    'discards invalid uploads and does not list them: %s', async (code) => {
      musicFailure = { status: 422, code };
      const rejected = await uploadFixture();
      expect(rejected.statusCode).toBe(422);
      expect(rejected.json()).toMatchObject({ error: { code } });
      expect(await prisma.musicTrack.findUnique({ where: { id: track } })).toBeNull();
      expect((await app.inject({ url: '/admin/music', headers: adminHeaders })).json()).toMatchObject({ data: [] });
    },
  );

  it('rejects an oversized upload before creating a reservation', async () => {
    const response = await app.inject({
      method: 'PUT', url: adminTrackUrl,
      headers: { ...adminHeaders, 'content-type': 'audio/mpeg', 'x-music-title': 'Piano', 'x-music-license': 'Fixture' },
      payload: Buffer.alloc(5 * 1024 * 1024 + 1),
    });
    expect(response.statusCode).toBe(413);
    expect(await prisma.musicTrack.findUnique({ where: { id: track } })).toBeNull();
  });

  it('discards a reservation if the media service rejects the upload size', async () => {
    musicFailure = { status: 413, code: 'INVALID_REQUEST' };
    const response = await uploadFixture();
    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ error: { code: 'MUSIC_TOO_LARGE' } });
    expect(await prisma.musicTrack.findUnique({ where: { id: track } })).toBeNull();
  });

  it.each(['MUSIC_ENCODE', 'MUSIC_TIMEOUT', 'MUSIC_UPLOAD_BUSY', 'STORAGE_UNAVAILABLE', 'MUSIC_SCANNER_UNAVAILABLE'])(
    'preserves a pending reservation for retryable failure: %s', async (code) => {
      musicFailure = { status: 503, code };
      const failed = await uploadFixture();
      expect(failed.statusCode).toBe(503);
      expect(failed.json()).toMatchObject({ error: { code } });
      expect((await app.inject({ url: '/admin/music', headers: adminHeaders })).json()).toMatchObject({ data: [{ id: track, status: 'PENDING' }] });
      musicFailure = undefined;
      expect((await uploadFixture()).json()).toMatchObject({ data: { id: track, status: 'DRAFT' } });
    },
  );

  it('cleans only unreferenced rejected rows, hides referenced legacy rejections, and preserves active and pending rows', async () => {
    const ids = ['301', '302', '303', '304', '305'].map((suffix) => '00000000-0000-4000-8000-000000000' + suffix);
    const statuses = ['REJECTED', 'REJECTED', 'ACTIVE', 'PENDING', 'REJECTED'] as const;
    for (const [index, status] of statuses.entries()) {
      await prisma.musicTrack.create({ data: { id: ids[index], status, title: status, license: 'Fixture', uploadHash: 'a'.repeat(64) } });
    }
    await prisma.themePresentation.update({ where: { themeId: 'botanical' }, data: { demoMusicId: ids[1] } });
    await prisma.invitation.create({ data: { orderId, themeId: 'floral', slug, content, musicId: ids[4], orderVersion: 1 } });
    await prisma.$executeRawUnsafe(await readFile('prisma/migrations/20261209070000_discard_rejected_music/migration.sql', 'utf8'));
    expect((await prisma.musicTrack.findMany({ orderBy: { id: 'asc' }, select: { id: true, status: true } })))
      .toEqual([{ id: ids[1], status: 'REJECTED' }, { id: ids[2], status: 'ACTIVE' }, { id: ids[3], status: 'PENDING' }, { id: ids[4], status: 'REJECTED' }]);
    const listing = await app.inject({ url: '/admin/music', headers: adminHeaders });
    expect(listing.json().data).toHaveLength(2);
    expect(listing.json().data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: ids[2], status: 'ACTIVE' }), expect.objectContaining({ id: ids[3], status: 'PENDING' }),
    ]));
  });

  it('serializes setting demo music against archival and rejects a stale demo URL', async () => {
    await activeTrack();
    const theme = await prisma.themePresentation.findUniqueOrThrow({ where: { themeId: 'botanical' } });
    const changeDemo = (expectedVersion: number, musicId: string | null) => app.inject({
      method: 'PATCH', url: '/admin/themes/botanical/music', headers: adminHeaders,
      payload: { expectedVersion, musicId },
    });
    const [demo, archive] = await Promise.all([changeDemo(theme.version, track), setTrack('ARCHIVED')]);
    expect([demo.statusCode, archive.statusCode].sort()).toEqual([200, 409]);
    const url = `/music/demo/botanical/${track}`;
    if (demo.statusCode === 200) {
      expect((await app.inject(url)).statusCode).toBe(200);
      expect((await changeDemo(theme.version, null)).statusCode).toBe(409);
      expect((await changeDemo(theme.version + 1, null)).statusCode).toBe(200);
      expect((await setTrack('ARCHIVED')).statusCode).toBe(200);
    }
    expect((await app.inject(url)).statusCode).toBe(404);
  });

  it('serializes archival against publication and allows a draft to switch to no music', async () => {
    await activeTrack();
    expect((await save(0, slug, orderId, content, track)).statusCode).toBe(201);
    expect((await app.inject({ url: reviewUrl, headers: otherHeaders })).statusCode).toBe(404);
    expect((await app.inject({ url: reviewUrl, headers: customerHeaders })).statusCode).toBe(200);
    const [published, archived] = await Promise.all([publish(), setTrack('ARCHIVED')]);
    expect(archived.statusCode).toBe(200);
    if (published.statusCode === 200) {
      expect((await app.inject(liveUrl)).statusCode).toBe(200);
      expect((await expire(2)).statusCode).toBe(200);
      expect((await app.inject(liveUrl)).statusCode).toBe(410);
    } else {
      expect(published.statusCode).toBe(409);
      expect(published.json()).toMatchObject({ error: { code: 'MUSIC_UNAVAILABLE' } });
      expect((await app.inject(liveUrl)).statusCode).toBe(404);
      expect((await save(1, slug, orderId, content, null)).statusCode).toBe(200);
      expect((await publish(2)).statusCode).toBe(200);
      expect((await app.inject(liveUrl)).statusCode).toBe(404);
    }
  });

  it('keeps published audio after archival and blocks it for a rights withdrawal', async () => {
    await activeTrack();
    expect((await save(0, slug, orderId, content, track)).statusCode).toBe(201);
    expect((await publish()).statusCode).toBe(200);
    expect((await app.inject(`/${slug}`)).json()).toMatchObject({ data: { musicId: track } });
    expect((await setTrack('ARCHIVED')).statusCode).toBe(200);
    expect((await app.inject(liveUrl)).statusCode).toBe(200);
    expect((await setTrack('BLOCKED')).statusCode).toBe(200);
    expect((await app.inject(liveUrl)).statusCode).toBe(404);
    expect((await app.inject(`/${slug}`)).statusCode).toBe(200);
    expect((await expire(2)).statusCode).toBe(200);
    expect((await app.inject(liveUrl)).statusCode).toBe(410);
  });
});
