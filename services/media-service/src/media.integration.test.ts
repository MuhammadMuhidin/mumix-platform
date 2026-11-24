import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaPg } from '@prisma/adapter-pg';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createApp } from '@/app';
import { PrismaClient } from '@/generated/prisma/client';
import { createMediaCleanup, createMediaRepo, createMediaUseCases, mediaKeys, registerMediaRoutes } from '@/modules/media';
import { validateUpload } from '@/shared/codecs';
import { ApiError } from '@/shared/http';
import { createOrderGuard } from '@/shared/order-client';
import { createObjectStore, type ObjectStore } from '@/shared/storage';
import { createMediaProcessor } from '@/worker/media';

const orderId = '00000000-0000-4000-8000-000000000001';
const secondOrderId = '00000000-0000-4000-8000-000000000002';
const customerId = '00000000-0000-4000-8000-000000000003';
const foreignOrderId = '00000000-0000-4000-8000-000000000004';
const headers = { authorization: `Bearer ${'C'.repeat(43)}`, 'x-request-id': 'media-test' };
const prefix = `/orders/${orderId}/media`;
const day = 86_400_000;

const objects = new Map<string, { bytes: Buffer; contentType: string }>();
function get(key: string, contentType: string, size: number) {
  const object = objects.get(key);
  if (!object) throw new ApiError(409, 'UPLOAD_MISSING', 'Upload first');
  if (object.contentType !== contentType || object.bytes.length !== size) {
    throw new ApiError(422, 'UPLOAD_MISMATCH', 'Unexpected content');
  }
  return object.bytes;
}
const store: ObjectStore = {
  presignDownload: vi.fn(async () => ({ url: 'http://minio.test/download' })),
  async presign(key, contentType, size) {
    return {
      url: `http://minio:9000/media/${key}`, expiresInSeconds: 900,
      headers: { 'content-type': contentType, 'content-length': String(size) },
    };
  },
  async readUpload(key, contentType, size) { return get(key, contentType, size); },
  async readOriginal(key, contentType, size) { return get(key, contentType, size); },
  async put(key, bytes, contentType) { objects.set(key, { bytes, contentType }); },
  async remove(keys) { keys.forEach((key) => objects.delete(key)); },
};

let db: PGlite;
let socket: PGLiteSocketServer;
let prisma: PrismaClient;
let app: ReturnType<typeof createApp>;
let repo: ReturnType<typeof createMediaRepo>;
let photo: Buffer;
let orderStatus = 'ASSIGNED';
let invitationStatus = 'ASSIGNED';
const publishInvitation = vi.fn(async () => { invitationStatus = 'LIVE'; return { status: 'LIVE' }; });
const enqueue = vi.fn<(id: string) => Promise<void>>(async () => {});

beforeAll(async () => {
  db = await PGlite.create();
  await db.exec(await readFile('prisma/migrations/20261121140000_create_media_assets/migration.sql', 'utf8'));
  await db.exec(await readFile('prisma/migrations/20261124163000_stable_media_slots/migration.sql', 'utf8'));
  socket = new PGLiteSocketServer({ db, port: 0 });
  await socket.start();
  prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: `postgresql://postgres:postgres@${socket.getServerConn()}/postgres`, max: 1 }),
  });
  repo = createMediaRepo(prisma);
  app = createApp(async () => {}, false);
  const useCases = createMediaUseCases(repo, store, createOrderGuard('http://order-service:4002', 'http://invitation-service:4003'), validateUpload, publishInvitation);
  registerMediaRoutes(app, useCases, enqueue);
  photo = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#4682b4' } }).png().toBuffer();
}, 15_000);

beforeEach(async () => {
  orderStatus = 'ASSIGNED';
  invitationStatus = 'ASSIGNED';
  publishInvitation.mockClear();
  vi.stubGlobal('fetch', vi.fn(async (url: URL, options: RequestInit) => {
    const requestHeaders = new Headers(options.headers);
    expect(requestHeaders.get('x-request-id')).toBe('media-test');
    if (requestHeaders.get('authorization') !== headers.authorization) return new Response(null, { status: 403 });
    if (url.hostname === 'invitation-service') return Response.json({ success: true, data: { status: invitationStatus } });
    expect(url.pathname).toBe('/orders');
    return Response.json({
      success: true,
      data: [orderId, secondOrderId].map((id) => ({
        id, customerId, themeId: 'floral', status: orderStatus, version: 1,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      })),
    });
  }));
  await prisma.mediaAsset.updateMany({ data: { replacesId: null } });
  await prisma.mediaAsset.deleteMany();
  await prisma.mediaOrder.deleteMany();
  objects.clear();
  enqueue.mockReset();
});

afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
  await socket?.stop();
  await db?.close();
});

function reserve(payload: Record<string, unknown> = {}, url = prefix, requestHeaders: Record<string, string> = headers) {
  return app.inject({
    method: 'POST', url: `${url}/uploads`, headers: requestHeaders,
    payload: { expectedVersion: 1, contentType: 'image/png', sizeBytes: photo.length, ...payload },
  });
}

async function reserveAsset(payload: Record<string, unknown> = {}) {
  const response = await reserve(payload);
  expect(response.statusCode).toBe(201);
  const { data } = response.json<{ data: { asset: { id: string; orderId: string; status: string } } }>();
  expect(data.asset.status).toBe('PENDING');
  return data.asset;
}

function confirm(id: string) {
  return app.inject({ method: 'POST', url: `${prefix}/${id}/confirm`, headers, payload: { expectedVersion: 1 } });
}

function remove(id: string) {
  return app.inject({ method: 'DELETE', url: `${prefix}/${id}`, headers, payload: { expectedVersion: 1 } });
}

async function uploadPhoto(payload: Record<string, unknown> = {}) {
  const asset = await reserveAsset(payload);
  await store.put(mediaKeys(asset).staging, photo, 'image/png');
  const response = await confirm(asset.id);
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ data: { status: 'ATTACHED' } });
  return asset;
}

it('enforces the separate photo and video quotas across concurrent requests for an order', async () => {
  await uploadPhoto();
  const photos = await Promise.all(Array.from({ length: 15 }, () => reserve()));
  expect(photos.filter(({ statusCode }) => statusCode === 201)).toHaveLength(12);
  const rejected = photos.filter(({ statusCode }) => statusCode === 409);
  expect(rejected).toHaveLength(3);
  expect(rejected[0]?.json()).toMatchObject({ error: { code: 'MEDIA_QUOTA_EXCEEDED' } });

  const video = { contentType: 'video/mp4', sizeBytes: 50 * 1024 * 1024 };
  const videos = await Promise.all([reserve(video), reserve(video)]);
  expect(videos.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  expect((await reserve({}, `/orders/${secondOrderId}/media`)).statusCode).toBe(201);
});

it('rejects oversized files, unauthorized requests, and invalid order states', async () => {
  expect((await reserve({ sizeBytes: 5 * 1024 * 1024 })).statusCode).toBe(201);
  expect((await reserve({ sizeBytes: 5 * 1024 * 1024 + 1 })).statusCode).toBe(413);
  expect((await reserve({ contentType: 'video/mp4', sizeBytes: 50 * 1024 * 1024 + 1 })).statusCode).toBe(413);
  expect((await reserve({ contentType: 'image/svg+xml' })).statusCode).toBe(400);
  expect((await reserve({}, prefix, {})).statusCode).toBe(401);
  expect((await reserve({}, prefix, { ...headers, authorization: `Bearer ${'A'.repeat(43)}` })).statusCode).toBe(403);
  expect((await reserve({}, `/orders/${foreignOrderId}/media`)).statusCode).toBe(404);
  expect((await reserve({ expectedVersion: 2 })).statusCode).toBe(409);
  orderStatus = 'LIVE';
  expect((await reserve()).statusCode).toBe(409);
  const liveReplacement = await reserve({ replacesId: foreignOrderId });
  expect(liveReplacement.statusCode).toBe(409);
  expect(liveReplacement.json()).toMatchObject({ error: { code: 'MEDIA_LOCKED' } });
  orderStatus = 'EXPIRED';
  expect((await reserve()).statusCode).toBe(410);
});

it('checks staged bytes, keeps an immutable original, and produces both photo variants after confirmation', async () => {
  const asset = await reserveAsset();
  const keys = mediaKeys(asset);
  expect((await confirm(asset.id)).statusCode).toBe(409);
  await store.put(keys.staging, photo.subarray(1), 'image/png');
  expect((await confirm(asset.id)).statusCode).toBe(422);
  await store.put(keys.staging, Buffer.alloc(photo.length), 'image/png');
  expect((await confirm(asset.id)).statusCode).toBe(422);
  expect(await prisma.mediaAsset.findUnique({ where: { id: asset.id } })).toMatchObject({ status: 'PENDING' });

  enqueue.mockRejectedValueOnce(new Error('Redis unavailable'));
  await store.put(keys.staging, photo, 'image/png');
  expect((await confirm(asset.id)).statusCode).toBe(200);
  expect(enqueue).toHaveBeenCalledWith(asset.id);
  await store.put(keys.staging, Buffer.alloc(photo.length), 'image/png');
  expect((await confirm(asset.id)).statusCode).toBe(200);
  expect(objects.get(keys.original)?.bytes).toEqual(photo);

  await createMediaProcessor(repo, store)(asset.id);
  const webp = objects.get(keys.webp);
  const og = objects.get(keys.og);
  expect(webp?.contentType).toBe('image/webp');
  if (!og) throw new Error('Missing thumbnail');
  expect(og.bytes.length).toBeLessThan(300_000);
  expect(await sharp(og.bytes).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
  expect((await confirm(asset.id)).json()).toMatchObject({ data: { variants: { webp: keys.webp, openGraph: keys.og } } });
});

it('rejects confirmation if the order expires during object verification', async () => {
  const asset = await reserveAsset();
  const keys = mediaKeys(asset);
  await store.put(keys.staging, photo, 'image/png');
  const readUpload = vi.spyOn(store, 'readUpload').mockImplementationOnce(async (key, contentType, size) => {
    orderStatus = 'EXPIRED';
    return get(key, contentType, size);
  });
  try {
    expect((await confirm(asset.id)).statusCode).toBe(410);
    expect(await prisma.mediaAsset.findUnique({ where: { id: asset.id } })).toMatchObject({ status: 'PENDING' });
  } finally {
    readUpload.mockRestore();
  }
});

it('shares the quota slot during replacement and collects pending and orphaned files on schedule', async () => {
  const old = await uploadPhoto();
  for (let i = 0; i < 12; i++) await reserveAsset();
  expect((await remove(old.id)).statusCode).toBe(409);

  const canceled = await reserveAsset({ replacesId: old.id });
  expect((await reserve({ replacesId: old.id })).statusCode).toBe(409);
  expect((await reserve()).statusCode).toBe(409);
  expect((await remove(canceled.id)).statusCode).toBe(204);
  expect(await prisma.mediaAsset.findUnique({ where: { id: old.id } })).toMatchObject({ status: 'ATTACHED' });

  const stale = await reserveAsset({ replacesId: old.id });
  await store.put(mediaKeys(stale).staging, photo, 'image/png');
  await prisma.mediaAsset.update({ where: { id: stale.id }, data: { createdAt: new Date(Date.now() - day - 1000) } });
  expect((await confirm(stale.id)).statusCode).toBe(410);
  const runCleanup = createMediaCleanup(repo, store);
  await runCleanup(new Date());
  expect(objects.has(mediaKeys(stale).staging)).toBe(false);
  expect(await prisma.mediaAsset.findUnique({ where: { id: stale.id } })).toBeNull();
  expect(await prisma.mediaAsset.findUnique({ where: { id: old.id } })).toMatchObject({ status: 'ATTACHED' });

  await createMediaProcessor(repo, store)(old.id);
  const replacement = await uploadPhoto({ replacesId: old.id });
  expect(await prisma.mediaAsset.findUnique({ where: { id: old.id } })).toMatchObject({ status: 'REPLACING' });
  expect(await repo.resolveSlot(orderId, old.id)).toMatchObject({ id: old.id });
  expect(await repo.resolveSlot(secondOrderId, old.id)).toBeNull();
  expect((await repo.listAttached(orderId)).map(item => item.id)).toEqual([old.id]);
  await createMediaProcessor(repo, store)(replacement.id);
  expect(await repo.resolveSlot(orderId, old.id)).toMatchObject({ id: replacement.id, slotId: old.id });
  expect(await prisma.mediaAsset.findUnique({ where: { id: old.id } })).toMatchObject({ status: 'ORPHANED' });
  expect(objects.has(mediaKeys(old).original)).toBe(true);
  await runCleanup(new Date(Date.now() + 7 * day + 1000));
  expect(objects.has(mediaKeys(old).original)).toBe(false);
  expect(objects.has(mediaKeys(replacement).staging)).toBe(false);
  expect(objects.has(mediaKeys(replacement).original)).toBe(true);
  expect(await repo.resolveSlot(orderId, old.id)).toMatchObject({ id: replacement.id });
  const next = await uploadPhoto({ replacesId: old.id });
  expect(await repo.resolveSlot(orderId, old.id)).toMatchObject({ id: replacement.id });
  await createMediaProcessor(repo, store)(next.id);
  expect(await repo.resolveSlot(orderId, old.id)).toMatchObject({ id: next.id, slotId: old.id });
});

it('includes size and type in the MinIO PUT signature', async () => {
  const s3 = createObjectStore({
    MINIO_ENDPOINT: 'http://minio:9000', MINIO_BUCKET: 'wedding-media',
    MINIO_ACCESS_KEY: 'local-test', MINIO_SECRET_KEY: 'local-test-credential',
  });
  try {
    const result = await s3.presign('staging/order/photo', 'image/png', 42);
    const url = new URL(result.url);
    expect(url.pathname).toBe('/wedding-media/staging/order/photo');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(result.headers).toEqual({ 'content-length': '42', 'content-type': 'image/png' });
  } finally {
    s3.close();
  }
});

it('serializes publication with ready media and rejects stale reviews and later writes even before order sync', async () => {
  const photo = await uploadPhoto();
  const publish = (revisions: string[]) => app.inject({
    method: 'POST', url: `${prefix}/publish`, headers,
    payload: { expectedVersion: 1, invitationVersion: 1, revisions },
  });
  expect((await publish([])).json()).toMatchObject({ error: { code: 'MEDIA_NOT_READY' } });
  await createMediaProcessor(repo, store)(photo.id);
  expect((await publish([])).json()).toMatchObject({ error: { code: 'REVIEW_CHANGED' } });
  expect(publishInvitation).not.toHaveBeenCalled();
  expect((await publish([mediaKeys(photo).webp])).statusCode).toBe(200);
  expect(publishInvitation).toHaveBeenCalledOnce();
  expect((await reserve()).json()).toMatchObject({ error: { code: 'MEDIA_LOCKED' } });
  expect((await confirm(photo.id)).statusCode).toBe(409);
  expect((await remove(photo.id)).statusCode).toBe(409);
});
