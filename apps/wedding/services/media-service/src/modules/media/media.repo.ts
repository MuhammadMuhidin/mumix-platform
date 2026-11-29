import type { MediaAsset, Prisma, PrismaClient } from '@/generated/prisma/client';

const quotaStatuses = ['PENDING', 'ATTACHED'] as const;
const batchSize = 100;

export function createMediaRepo(prisma: PrismaClient) {
  return {
    async withOrder<T>(orderId: string, run: (tx: Prisma.TransactionClient) => Promise<T>) {
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`INSERT INTO "MediaOrder" ("id") VALUES (${orderId}::uuid) ON CONFLICT DO NOTHING`;
        // Lock a row even for the first upload, when there are no assets to lock.
        await tx.$queryRaw`SELECT "id" FROM "MediaOrder" WHERE "id" = ${orderId}::uuid FOR UPDATE`;
        return run(tx);
      }, { isolationLevel: 'ReadCommitted', timeout: 60_000, maxWait: 5000 });
    },
    quotaUsed(tx: Prisma.TransactionClient, orderId: string, kind: MediaAsset['kind']) {
      return tx.mediaAsset.count({ where: { orderId, kind, status: { in: [...quotaStatuses] } } });
    },
    find(tx: Prisma.TransactionClient, orderId: string, id: string) {
      return tx.mediaAsset.findUnique({ where: { id, orderId } });
    },
    findSlot(tx: Prisma.TransactionClient, orderId: string, id: string) {
      return tx.mediaAsset.findFirst({
        where: { orderId, status: { in: ['ATTACHED', 'REPLACING'] }, replacesId: null,
          OR: [{ id, slotId: null }, { slotId: id }] },
      });
    },
    resolveSlot(orderId: string, id: string) {
      return prisma.mediaAsset.findFirst({
        where: { orderId, status: { in: ['ATTACHED', 'REPLACING'] }, replacesId: null,
          OR: [{ id, slotId: null }, { slotId: id }] },
      });
    },
    pendingProcessing(afterId?: string) {
      return prisma.mediaAsset.findMany({
        where: { status: { in: ['ATTACHED', 'REPLACING'] }, processedAt: null, id: afterId && { gt: afterId } },
        orderBy: { id: 'asc' },
        take: batchSize,
      });
    },
    cleanupCandidates(pendingBefore: Date, orphanedBefore: Date, afterId?: string) {
      return prisma.mediaAsset.findMany({
        where: {
          id: afterId && { gt: afterId },
          OR: [
            { status: 'PENDING', createdAt: { lt: pendingBefore } },
            { status: 'ATTACHED', replacesId: { not: null }, processedAt: null, createdAt: { lt: pendingBefore } },
            { status: 'ORPHANED', orphanedAt: { lt: orphanedBefore } },
            { status: { in: ['ATTACHED', 'REPLACING'] }, stagingDeletedAt: null, createdAt: { lt: pendingBefore } },
          ],
        },
        orderBy: { id: 'asc' },
        take: batchSize,
      });
    },
    listAttached(orderId: string) {
      return prisma.mediaAsset.findMany({
        where: { orderId, status: { in: ['ATTACHED', 'REPLACING'] }, replacesId: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    },
    findById(id: string) {
      return prisma.mediaAsset.findUnique({ where: { id } });
    },
  };
}
