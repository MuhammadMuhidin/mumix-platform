import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { createApp } from '@/app';
import { PrismaClient } from '@/generated/prisma/client';
import { createInvitationsRepo, createInvitationsUseCases, createOrderSync } from '@/modules/invitations';
import { createMusicRepo, createMusicUseCases } from '@/modules/music';
import { createInvitationRedis, createRedisClient } from '@/shared/redis';
import { createInvitationPostgresState, startGuestStateCleanup } from '@/shared/postgres-state';
import { ApiError } from '@/shared/http';
import { createAuthClient, createOrderClient } from '@/shared/service-client';
import { startNotificationRelay } from '@/shared/notification-relay';
import { invitationDeadline } from '@/modules/invitations/invitation-deadline';

const config = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4003),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  INVITATION_STATE_BACKEND: z.enum(['redis', 'postgres']).default('redis'),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).default('redis://redis:6379'),
  AUTH_SERVICE_URL: z.url({ protocol: /^https?$/ }).default('http://wedding-core:4001'),
  ORDER_SERVICE_URL: z.url({ protocol: /^https?$/ }).default('http://wedding-backend:4002'),
  ORDER_STATUS_SYNC_TOKEN: z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/),
  MEDIA_DELIVERY_TOKEN: z.preprocess(
    (value) => value === '' ? undefined : value,
    z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/).optional(),
  ),
  MEDIA_SERVICE_URL: z.url({ protocol: /^https?$/ }).default('http://wedding-backend:4004'),
  INVITATION_TRUST_PROXY: z.string().optional(),
}).parse(process.env);

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: config.DATABASE_URL,
    connectionTimeoutMillis: 1000,
    query_timeout: 1500,
  }),
});
const redis = config.INVITATION_STATE_BACKEND === 'redis' ? createRedisClient(config.REDIS_URL) : undefined;
const orders = createOrderClient(config.ORDER_SERVICE_URL, config.ORDER_STATUS_SYNC_TOKEN);
const orderSync = createOrderSync(prisma, orders, (error) => {
  app.log.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Order status sync will retry');
});
const invitationRepo = createInvitationsRepo(prisma);
const invitationRedis = redis ? createInvitationRedis(redis) : createInvitationPostgresState(prisma);
const app = createApp(async () => {
  await prisma.invitation.count({ where: { id: '00000000-0000-0000-0000-000000000000' } });
  if (!redis) await prisma.$queryRaw`SELECT 1 FROM wedding_guest_windows LIMIT 1`;
}, true, {
  invitations: createInvitationsUseCases(invitationRepo, orders, invitationRedis, orderSync),
  auth: createAuthClient(config.AUTH_SERVICE_URL),
  trustProxy: config.INVITATION_TRUST_PROXY || undefined,
  mediaDeliveryToken: config.MEDIA_DELIVERY_TOKEN,
  music: createMusicUseCases(createMusicRepo(prisma), orders, config.MEDIA_SERVICE_URL, config.MEDIA_DELIVERY_TOKEN),
  async listThemeCatalog() {
    const [rows, availability] = await Promise.all([
      prisma.themePresentation.findMany({ orderBy: { displayOrder: 'asc' } }),
      orders.listThemeAvailability('theme-catalog'),
    ]);
    const enabled = new Set(availability.filter((theme) => theme.active).map((theme) => theme.themeId));
    return rows.filter((row) => enabled.has(row.themeId)).map(row => {
      const demo = z.object({ bride: z.string(), groom: z.string() }).safeParse(row.demoContent);
      const labels = z.object({ navEvents: z.string(), navGallery: z.string(), coverEyebrow: z.string() }).safeParse(row.labels);
      if (!demo.success || !labels.success) throw new ApiError(500, 'INVALID_THEME_PRESENTATION', 'Invalid theme database content');
      return {
        id: row.themeId, name: row.name, code: row.code, category: row.category,
        description: row.description, originalPrice: row.originalPrice, price: row.price,
        previewBride: demo.data.bride, previewGroom: demo.data.groom,
        previewEventsLabel: labels.data.navEvents, previewGalleryLabel: labels.data.navGallery,
        previewCaption: labels.data.coverEyebrow,
      };
    });
  },
  async listAdminThemes() {
    return prisma.themePresentation.findMany({
      orderBy: { displayOrder: 'asc' },
      select: {
        themeId: true, name: true, code: true, category: true, description: true,
        price: true, originalPrice: true, version: true, demoMusicId: true,
      },
    });
  },
  async updateThemePricing(themeId, expectedVersion, price, originalPrice) {
    const [updated] = await prisma.themePresentation.updateManyAndReturn({
      where: { themeId, version: expectedVersion },
      data: { price, originalPrice, version: { increment: 1 } },
    });
    if (!updated) throw new ApiError(409, 'THEME_PRICE_CONFLICT', 'Pricing was changed; reload first');
    return { themeId: updated.themeId, price: updated.price,
      originalPrice: updated.originalPrice, version: updated.version };
  },
  async getThemePresentation(themeId) {
    const data = await prisma.themePresentation.findUnique({ where: { themeId } });
    if (!data) throw new ApiError(404, 'THEME_NOT_FOUND', 'Theme presentation was not found');
    return { theme: { id: data.themeId, name: data.name, code: data.code, category: data.category, description: data.description, originalPrice: data.originalPrice, price: data.price }, labels: data.labels, demoContent: data.demoContent, demoMedia: data.demoMedia, demoWishes: data.demoWishes, demoMusicId: data.demoMusicId };
  },
});
// Read-only, service-authenticated revalidation for the Auth SMTP worker.
const relayDigest=(value:string)=>createHash('sha256').update(value).digest();
const relayCredential=createHmac('sha256',config.ORDER_STATUS_SYNC_TOKEN).update('mumix/wedding/system-notification/v1').digest('hex');
app.get('/internal/system-notifications/invitations/:orderId',async(request,reply)=>{
  if(!timingSafeEqual(relayDigest('Bearer '+relayCredential),relayDigest(request.headers.authorization??'')))return reply.code(401).send({success:false});
  const params=z.strictObject({orderId:z.uuid()}).safeParse(request.params);
  if(!params.success)return reply.code(400).send({success:false});
  const invitation=await prisma.invitation.findUnique({where:{orderId:params.data.orderId},select:{status:true,publishedAt:true,expiredAt:true}});
  if(!invitation)return reply.code(404).send({success:false});
  const deadline=invitation.status==='EXPIRED'?invitation.expiredAt:invitation.publishedAt?invitationDeadline(invitation.publishedAt):null;
  return reply.header('cache-control','no-store').send({success:true,data:{status:invitation.status,deadline:deadline?.toISOString()??null}});
});
redis?.on('error', (error: Error) => app.log.warn({ errorName: error.name }, 'Redis unavailable'));

const stopStateCleanup = redis ? undefined : startGuestStateCleanup(prisma, () => app.log.warn('Guest rate limit cleanup will retry'));
const stopSync = orderSync.start();
const stopNotifications = startNotificationRelay({
  prisma,authUrl:config.AUTH_SERVICE_URL,token:config.ORDER_STATUS_SYNC_TOKEN,
  async resolve(job) {
    const invitation=await prisma.invitation.findUnique({where:{orderId:job.order_id},select:{id:true,status:true,publishedAt:true}});
    if (!invitation) return null;
    const expired=job.kind==='invitation.expired';
    if (invitation.status!==(expired?'EXPIRED':'LIVE')) return null;
    if (!expired && (!invitation.publishedAt || !job.deadline ||
      +invitationDeadline(invitation.publishedAt)!==+job.deadline || +job.deadline<=Date.now())) return null;
    if (await prisma.orderStatusEvent.count({where:{invitationId:invitation.id}})) return undefined;
    const response=await fetch(new URL('/internal/orders/'+job.order_id+'/status',config.ORDER_SERVICE_URL),{
      headers:{authorization:'Bearer '+config.ORDER_STATUS_SYNC_TOKEN},redirect:'error',signal:AbortSignal.timeout(1500),
    });
    if(!response.ok)throw new Error('NOTIFICATION_ORDER_UNAVAILABLE');
    const order=z.object({success:z.literal(true),data:z.object({id:z.uuid(),customerId:z.uuid(),status:z.enum(['ASSIGNED','LIVE','EXPIRED'])})}).parse(await response.json()).data;
    if(order.id!==job.order_id)return null;
    return order.status===(expired?'EXPIRED':'LIVE')?order.customerId:undefined;
  },
  reportFailure:()=>app.log.warn('Notification relay will retry'),
});
let expiryWork: Promise<void> | undefined;
async function expireDueInvitations() {
  for (const item of await invitationRepo.dueForExpiry()) {
    const updated = await invitationRepo.transition(item.id, item.version, item.orderVersion, 'EXPIRED', randomUUID(), item.musicId);
    if (updated) await invitationRedis.invalidate(item.slug);
  }
}
const expiryTimer = setInterval(() => {
  if (expiryWork) return;
  expiryWork = expireDueInvitations().catch((error: unknown) => {
    app.log.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Invitation expiry will retry');
  }).finally(() => { expiryWork = undefined; });
}, 30_000);
expiryTimer.unref();
app.addHook('onClose', async () => {
  clearInterval(expiryTimer);
  await expiryWork;
  await stopNotifications();
  await stopSync();
  await stopStateCleanup?.();
  redis?.disconnect();
  await prisma.$disconnect();
});

let closing = false;

async function stop() {
  if (closing) return;
  closing = true;

  try {
    await app.close();
  } catch (error) {
    app.log.error({ err: error }, 'Shutdown failed');
    process.exitCode = 1;
  }
}

process.once('SIGTERM', () => void stop());
process.once('SIGINT', () => void stop());

void app.listen({ host: '0.0.0.0', port: config.PORT }).catch(async (error: unknown) => {
  if (closing) return;
  app.log.error({ err: error }, 'Startup failed');
  process.exitCode = 1;
  await stop();
});
