import type { MusicStatus, Prisma, PrismaClient } from '@/generated/prisma/client';
import { ApiError } from '@/shared/http';

const trackFields = { id: true, title: true, license: true, status: true } as const;

export async function requireActiveTrack(tx: Prisma.TransactionClient, id: string | null) {
  if (!id) return;
  const [track] = await tx.$queryRaw<{ status: MusicStatus }[]>`
    SELECT status FROM "MusicTrack" WHERE id = ${id}::uuid FOR SHARE
  `;
  if (track?.status !== 'ACTIVE') throw new ApiError(409, 'MUSIC_UNAVAILABLE', 'Select another track or no music');
}

export function createMusicRepo(prisma: PrismaClient) {
  return {
    listAdmin: () => prisma.musicTrack.findMany({
      where: { status: { not: 'REJECTED' } }, orderBy: { createdAt: 'desc' }, select: trackFields,
    }),
    listCatalog: () => prisma.musicTrack.findMany({
      where: { status: 'ACTIVE' }, orderBy: [{ title: 'asc' }, { id: 'asc' }], select: { id: true, title: true },
    }),
    async reserve(data: { id: string; title: string; license: string; uploadHash: string }) {
      await prisma.musicTrack.createMany({ data, skipDuplicates: true });
      const track = await prisma.musicTrack.findUniqueOrThrow({ where: { id: data.id } });
      if (track.uploadHash !== data.uploadHash || track.title !== data.title || track.license !== data.license) {
        throw new ApiError(409, 'MUSIC_UPLOAD_CONFLICT', 'Upload has already been reserved for another file');
      }
      return track.status;
    },
    discardInvalid: (id: string, uploadHash: string) => prisma.musicTrack.deleteMany({
      where: {
        id, uploadHash, status: { in: ['PENDING', 'REJECTED'] },
        invitations: { none: {} }, demos: { none: {} },
      },
    }),
    async confirm(id: string) {
      await prisma.musicTrack.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'DRAFT' } });
      return prisma.musicTrack.findUniqueOrThrow({ where: { id }, select: trackFields });
    },
    setStatus(id: string, status: 'ACTIVE' | 'ARCHIVED' | 'BLOCKED') {
      return prisma.$transaction(async (tx) => {
        const [track] = await tx.$queryRaw<{ status: MusicStatus }[]>`
          SELECT status FROM "MusicTrack" WHERE id = ${id}::uuid FOR UPDATE
        `;
        if (!track) throw new ApiError(404, 'MUSIC_NOT_FOUND', 'Track was not found');
        if (status !== track.status) {
          const allowed = (track.status === 'DRAFT' && status === 'ACTIVE')
            || (track.status === 'ACTIVE' && status !== 'ACTIVE')
            || (track.status === 'ARCHIVED' && status === 'BLOCKED');
          if (!allowed) throw new ApiError(409, 'MUSIC_CONFLICT', 'Track status has changed');
          if (status === 'ARCHIVED' && await tx.themePresentation.findFirst({ where: { demoMusicId: id }, select: { themeId: true } })) {
            throw new ApiError(409, 'MUSIC_USED_IN_DEMO', 'Remove the track from the theme demo first');
          }
        }
        return tx.musicTrack.update({ where: { id }, data: { status }, select: trackFields });
      });
    },
    setDemo(themeId: string, expectedVersion: number, demoMusicId: string | null) {
      return prisma.$transaction(async (tx) => {
        await requireActiveTrack(tx, demoMusicId);
        const [theme] = await tx.themePresentation.updateManyAndReturn({
          where: { themeId, version: expectedVersion },
          data: { demoMusicId, version: { increment: 1 } },
          select: { themeId: true, demoMusicId: true, version: true },
        });
        if (!theme) throw new ApiError(409, 'THEME_CONFLICT', 'Theme has changed; reload first');
        return theme;
      });
    },
    findTrack: (id: string) => prisma.musicTrack.findUnique({ where: { id }, select: { status: true } }),
    findDemo: (themeId: string) => prisma.themePresentation.findUnique({
      where: { themeId }, select: { demoMusic: { select: { id: true, status: true } } },
    }),
  };
}
