import sanitizeHtml from 'sanitize-html';
import { themeContent } from './content.schema';
import type { Invitation, InvitationStatus, Prisma } from '@/generated/prisma/client';
import { ApiError } from '@/shared/http';
import type { createInvitationRedis, PublicInvitation } from '@/shared/redis';
import type { createOrderClient } from '@/shared/service-client';
import { type createInvitationsRepo, requireLive } from './invitations.repo';
import type { createOrderSync } from './order-sync';

const reservedSlugs = new Set([
  'admin', 'login', 'register', 'dashboard', 'cart', 'checkout', 'template', 'collections', 'demo', 'api', 'assets',
  'static', '_next', 'health', 'expired', '404', '500', 'robots.txt', 'sitemap.xml',
]);
const validSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

interface CustomerAccess {
  orderId: string;
  customerId: string;
  authorization: string;
  requestId: string;
}

function conflict() {
  return new ApiError(409, 'INVITATION_CONFLICT', 'Invitation state or version has changed');
}

function slugTaken() {
  return new ApiError(409, 'SLUG_TAKEN', 'Slug is already in use');
}

function validateSlug(slug: string) {
  if (reservedSlugs.has(slug)) throw new ApiError(400, 'RESERVED_SLUG', 'Slug is reserved');
  if (slug.length < 3 || slug.length > 60 || !validSlug.test(slug)) {
    throw new ApiError(400, 'INVALID_SLUG', 'Slug must contain 3–60 lowercase letters, digits or hyphens');
  }
}

function checkMutable<T extends { status: InvitationStatus; version: number }>(invitation: T, version: number):
  asserts invitation is T & { status: 'ASSIGNED' | 'LIVE' } {
  if (invitation.status === 'EXPIRED') {
    throw new ApiError(410, 'INVITATION_EXPIRED', 'Invitation has expired');
  }
  if (invitation.version !== version) throw conflict();
}

function requirePublishableContent(content: Prisma.JsonValue | Prisma.InputJsonObject) {
  if (!themeContent.safeParse(content).success) {
    throw new ApiError(400, 'INCOMPLETE_INVITATION', 'Invitation content is required for a live invitation');
  }
}

function cleanText(input: string) {
  const text = sanitizeHtml(input, { allowedTags: [], allowedAttributes: {} }).trim();
  if (!text) throw new ApiError(400, 'INVALID_INPUT', 'Guest text must contain visible text');
  return text;
}

function invitationData({
  id, orderId, themeId, slug, content, status, version, publishedAt, expiredAt, createdAt, updatedAt, musicId,
}: Invitation) {
  return { id, orderId, themeId, slug, content, status, version, publishedAt, expiredAt, createdAt, updatedAt, musicId };
}

export function createInvitationsUseCases(
  repo: ReturnType<typeof createInvitationsRepo>,
  orders: Pick<ReturnType<typeof createOrderClient>, 'findOwned'>,
  redis: ReturnType<typeof createInvitationRedis>,
  orderSync: Pick<ReturnType<typeof createOrderSync>, 'flush'>,
) {
  const publicReads = new Map<string, Promise<PublicInvitation>>();

  async function ownedOrder(access: CustomerAccess) {
    const order = await orders.findOwned(access.orderId, access.authorization, access.requestId);
    if (order.customerId !== access.customerId) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order was not found');
    return order;
  }

  async function invitationForOrder(orderId: string) {
    const invitation = await repo.findByOrder(orderId);
    if (!invitation) throw new ApiError(404, 'INVITATION_NOT_FOUND', 'Invitation was not found');
    return invitation;
  }

  async function loadPublic(slug: string): Promise<PublicInvitation> {
    const invitation = await repo.findBySlug(slug);
    requireLive(invitation);
    const { themeId, content, status, version, publishedAt, musicId } = invitation;
    const data = { slug, themeId, content, status, version, musicId, publishedAt: publishedAt?.toISOString() ?? null };
    await redis.set(data);
    return data;
  }

  async function rateLimit(kind: 'wish' | 'rsvp', slug: string, ip: string, website?: string) {
    if (website?.trim()) throw new ApiError(400, 'INVALID_INPUT', 'Invalid request input');
    if (!await redis.allow(kind, slug, ip)) throw new ApiError(429, 'RATE_LIMITED', 'Try again in one minute');
  }

  async function syncTransition(
    invitation: Invitation,
    expectedVersion: number,
    orderVersion: number,
    status: 'LIVE' | 'EXPIRED',
    requestId: string,
  ) {
    const updated = await repo.transition(invitation.id, expectedVersion, orderVersion, status, requestId, invitation.musicId);
    if (!updated) throw conflict();
    await redis.invalidate(invitation.slug);
    const orderSynced = await orderSync.flush(invitation.id);
    return { data: invitationData(updated), orderSynced };
  }

  return {
    async liveMusic(slug: string, id: string) {
      const invitation = await repo.findMusicBySlug(slug);
      requireLive(invitation);
      if (invitation.music?.id !== id || !['ACTIVE', 'ARCHIVED'].includes(invitation.music.status)) {
        throw new ApiError(404, 'MUSIC_NOT_FOUND', 'Track was not found');
      }
      return { id };
    },
    async reviewMusic(access: CustomerAccess, id: string) {
      const order = await ownedOrder(access);
      const invitation = await repo.findMusicByOrder(order.id);
      if (order.status === 'EXPIRED' || invitation?.status === 'EXPIRED') {
        throw new ApiError(410, 'INVITATION_EXPIRED', 'Invitation has expired');
      }
      if (order.status !== 'ASSIGNED' || invitation?.status !== 'ASSIGNED'
        || invitation.music?.id !== id || invitation.music.status !== 'ACTIVE') {
        throw new ApiError(404, 'MUSIC_NOT_FOUND', 'Track was not found');
      }
      return { id };
    },
    async publicMediaOrder(slug: string) {
      const record = await repo.findPublicVersion(slug);
      requireLive(record);
      return { orderId: record.orderId };
    },
    async monitor(orderId: string) {
      const { slug, status, version, publishedAt, expiredAt } = await invitationForOrder(orderId);
      return { slug, status, version, publishedAt, expiredAt };
    },
    async read(access: CustomerAccess) {
      await ownedOrder(access);
      return invitationData(await invitationForOrder(access.orderId));
    },
    async save(
      access: CustomerAccess, expectedVersion: number, slug: string, content: Prisma.InputJsonObject, musicId?: string | null,
    ) {
      const order = await ownedOrder(access);
      const invitation = await repo.findByOrder(access.orderId);
      if (order.status === 'EXPIRED') throw new ApiError(410, 'INVITATION_EXPIRED', 'Invitation has expired');
      if (invitation) checkMutable(invitation, expectedVersion);
      if (order.status === 'LIVE' || invitation?.status === 'LIVE') throw new ApiError(409, 'INVITATION_LOCKED', 'Published invitations cannot be edited');
      if (!invitation && (order.status !== 'ASSIGNED' || expectedVersion !== 0)) throw conflict();
      validateSlug(slug);

      if (!invitation) {
        const created = await repo.create({
          orderId: order.id, orderVersion: order.version, themeId: order.themeId, slug, content, musicId,
        });
        if (created) return invitationData(created);
        if (await repo.findByOrder(order.id)) throw conflict();
        throw slugTaken();
      }

      if (order.status !== 'ASSIGNED' || invitation.status !== 'ASSIGNED') throw conflict();

      try {
        const selected = musicId === undefined ? invitation.musicId : musicId;
        const saved = await repo.save(invitation.id, expectedVersion, slug, content, selected, selected !== invitation.musicId);
        if (!saved) throw conflict();
        return invitationData(saved);
      } catch (error) {
        if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') throw error;
        throw slugTaken();
      }
    },
    async publish(access: CustomerAccess, expectedVersion: number) {
      const order = await ownedOrder(access);
      const invitation = await invitationForOrder(order.id);
      checkMutable(invitation, expectedVersion);
      if (order.status !== 'ASSIGNED' || invitation.status !== 'ASSIGNED') throw conflict();
      validateSlug(invitation.slug);
      requirePublishableContent(invitation.content);
      return syncTransition(invitation, expectedVersion, order.version, 'LIVE', access.requestId);
    },
    async expire(orderId: string, expectedVersion: number, requestId: string) {
      const invitation = await invitationForOrder(orderId);
      checkMutable(invitation, expectedVersion);
      if (invitation.status !== 'LIVE') throw conflict();
      return syncTransition(invitation, expectedVersion, invitation.orderVersion, 'EXPIRED', requestId);
    },
    async readPublic(slug: string) {
      // Check status and version even when Redis has a cached document.
      const [current, cached] = await Promise.all([repo.findPublicVersion(slug), redis.get(slug)]);
      requireLive(current);
      if (cached?.version === current.version) return cached;

      const key = `${slug}:${current.version}`;
      const active = publicReads.get(key);
      if (active) return active;
      const read = loadPublic(slug).finally(() => { publicReads.delete(key); });
      publicReads.set(key, read);
      return read;
    },
    async wish(slug: string, ip: string, input: { name: string; message: string; website?: string }) {
      await rateLimit('wish', slug, ip, input.website);
      return repo.addWish(slug, cleanText(input.name), cleanText(input.message));
    },
    async rsvp(slug: string, ip: string, input: {
      name: string; attendance: 'HADIR' | 'TIDAK_HADIR'; guestCount: number; website?: string;
    }) {
      await rateLimit('rsvp', slug, ip, input.website);
      return repo.addRsvp(slug, cleanText(input.name), input.attendance, input.guestCount);
    },
    publicGuestbook: repo.publicGuestbook,
    async responseCounts(access: CustomerAccess) {
      await ownedOrder(access);
      const invitation = await invitationForOrder(access.orderId);
      return repo.responseCounts(invitation.id);
    },
    async responses(access: CustomerAccess, skip: number, take: number) {
      await ownedOrder(access);
      const invitation = await invitationForOrder(access.orderId);
      return repo.responses(invitation.id, skip, take);
    },
  };
}
