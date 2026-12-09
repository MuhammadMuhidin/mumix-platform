import type { Attendance, InvitationStatus, OrderTransition, Prisma, PrismaClient } from '@/generated/prisma/client';
import { requireActiveTrack } from '@/modules/music/music.repo';
import { ApiError } from '@/shared/http';
import { invitationDeadline } from './invitation-deadline';

const recentFirst = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
const wishFields = { id: true, name: true, message: true, createdAt: true } as const;
const rsvpFields = { id: true, name: true, attendance: true, guestCount: true, createdAt: true } as const;

export function requireLive<T extends { status: InvitationStatus; publishedAt: Date | null }>(invitation: T | null):
  asserts invitation is T & { status: 'LIVE' } {
  if (invitation?.status === 'EXPIRED' || (invitation?.status === 'LIVE' && invitation.publishedAt && invitationDeadline(invitation.publishedAt).getTime() <= Date.now())) throw new ApiError(410, 'INVITATION_EXPIRED', 'Invitation has expired');
  if (invitation?.status !== 'LIVE') throw new ApiError(404, 'INVITATION_NOT_FOUND', 'Invitation was not found');
}

export function createInvitationsRepo(prisma: PrismaClient) {
  async function withLive<T>(
    slug: string,
    operation: (tx: Prisma.TransactionClient, invitationId: string) => Promise<T>,
  ) {
    return prisma.$transaction(async (tx) => {
      const invitation = await tx.invitation.findUnique({
        where: { slug }, select: { id: true, status: true, version: true, publishedAt: true },
      });
      requireLive(invitation);
      // With the version checked, hold a shared row lock until the guest operation commits.
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Invitation"
        WHERE id = ${invitation.id}::uuid AND version = ${invitation.version} AND status = 'LIVE'
          AND (("publishedAt" + interval '7 hours') + interval '1 month' - interval '7 hours') > (clock_timestamp() AT TIME ZONE 'UTC')
        FOR SHARE
      `;
      if (!locked) throw new ApiError(409, 'INVITATION_CONFLICT', 'Invitation has changed');
      return operation(tx, locked.id);
    });
  }

  return {
    dueForExpiry: () => prisma.$queryRaw<{ id: string; slug: string; version: number; orderVersion: number; musicId: string | null }[]>`
      SELECT id, slug, version, "orderVersion", "musicId" FROM "Invitation"
      WHERE status = 'LIVE' AND (("publishedAt" + interval '7 hours') + interval '1 month' - interval '7 hours') <= (clock_timestamp() AT TIME ZONE 'UTC')
      ORDER BY "publishedAt", id LIMIT 50
    `,
    findByOrder: (orderId: string) => prisma.invitation.findUnique({ where: { orderId } }),
    findBySlug: (slug: string) => prisma.invitation.findUnique({ where: { slug } }),
    findMusicBySlug: (slug: string) => prisma.invitation.findUnique({
      where: { slug }, select: { status: true, publishedAt: true, music: { select: { id: true, status: true } } },
    }),
    findMusicByOrder: (orderId: string) => prisma.invitation.findUnique({
      where: { orderId }, select: { status: true, music: { select: { id: true, status: true } } },
    }),
    findPublicVersion: (slug: string) => prisma.invitation.findUnique({
      where: { slug }, select: { orderId: true, status: true, version: true, publishedAt: true },
    }),
    create(data: Prisma.InvitationCreateManyInput) {
      return prisma.$transaction(async (tx) => {
        await requireActiveTrack(tx, data.musicId ?? null);
        const [created] = await tx.invitation.createManyAndReturn({ data, skipDuplicates: true });
        return created;
      });
    },
    save(id: string, version: number, slug: string, content: Prisma.InputJsonObject, musicId: string | null, musicChanged: boolean) {
      return prisma.$transaction(async (tx) => {
        if (musicChanged) await requireActiveTrack(tx, musicId);
        const [saved] = await tx.invitation.updateManyAndReturn({
          where: { id, version, status: 'ASSIGNED' },
          data: { slug, content, musicId, version: { increment: 1 } },
        });
        return saved;
      });
    },
    transition(id: string, version: number, orderVersion: number, status: OrderTransition, requestId: string, musicId: string | null) {
      return prisma.$transaction(async (tx) => {
        if (status === 'LIVE') await requireActiveTrack(tx, musicId);
        const now = new Date();
        const [updated] = await tx.invitation.updateManyAndReturn({
          where: { id, version, status: status === 'LIVE' ? 'ASSIGNED' : 'LIVE' },
          data: {
            status,
            version: { increment: 1 },
            orderVersion: orderVersion + 1,
            ...(status === 'LIVE' ? { publishedAt: now } : { expiredAt: now }),
          },
        });
        if (!updated) return undefined;
        await tx.orderStatusEvent.create({ data: { invitationId: id, orderVersion, status, requestId } });
        return updated;
      });
    },
    addWish(slug: string, name: string, message: string) {
      return withLive(slug, (tx, invitationId) => tx.guestWish.create({
        data: { invitationId, name, message }, select: wishFields,
      }));
    },
    addRsvp(slug: string, name: string, attendance: Attendance, guestCount: number) {
      return withLive(slug, (tx, invitationId) => tx.guestRsvp.create({
        data: { invitationId, name, attendance, guestCount }, select: rsvpFields,
      }));
    },
    publicGuestbook(slug: string, skip: number, take: number) {
      return withLive(slug, async (tx, invitationId) => {
        const wishes = await tx.guestWish.findMany({
          where: { invitationId }, select: wishFields, orderBy: [...recentFirst], skip, take,
        });
        const rsvps = await tx.guestRsvp.groupBy({
          by: ['attendance'], where: { invitationId }, _count: { _all: true }, _sum: { guestCount: true },
        });
        return {
          wishes,
          attendance: {
            attending: rsvps.find(({ attendance }) => attendance === 'HADIR')?._sum.guestCount ?? 0,
            declined: rsvps.find(({ attendance }) => attendance === 'TIDAK_HADIR')?._count._all ?? 0,
          },
        };
      });
    },
    async responseCounts(invitationId: string) {
      const where = { invitationId };
      const [wishes, rsvps] = await Promise.all([
        prisma.guestWish.count({ where }),
        prisma.guestRsvp.count({ where }),
      ]);
      return { wishes, rsvps };
    },
    async responses(invitationId: string, skip: number, take: number) {
      const [wishes, rsvps] = await Promise.all([
        prisma.guestWish.findMany({
          where: { invitationId }, select: wishFields, orderBy: [...recentFirst], skip, take,
        }),
        prisma.guestRsvp.findMany({
          where: { invitationId }, select: rsvpFields, orderBy: [...recentFirst], skip, take,
        }),
      ]);
      return { wishes, rsvps };
    },
  };
}
