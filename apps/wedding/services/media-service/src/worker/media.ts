import { UnrecoverableError, Worker } from 'bullmq';
import type { FastifyBaseLogger } from 'fastify';
import { Redis } from 'ioredis';
import { createMediaCleanup, type createMediaRepo, mediaKeys } from '@/modules/media';
import { renderPhoto, renderVideo } from '@/shared/codecs';
import { jobPayload, mediaQueue } from '@/shared/jobs';
import { redisErrorCode } from '@/shared/redis-error';
import type { ObjectStore } from '@/shared/storage';

type MediaRepo = ReturnType<typeof createMediaRepo>;

function isAttached(status: string) {
  return status === 'ATTACHED' || status === 'REPLACING';
}

export function createMediaProcessor(repo: MediaRepo, store: ObjectStore) {
  return async (assetId: string) => {
    const asset = await repo.findById(assetId);
    if (!asset || !isAttached(asset.status) || asset.processedAt) return;

    const keys = mediaKeys(asset);
    const original = await store.readOriginal(keys.original, asset.contentType, asset.sizeBytes);
    const variants = asset.kind === 'PHOTO'
      ? await renderPhoto(original).then(({ webp, openGraph }) => [
        { key: keys.webp, bytes: webp, contentType: 'image/webp' },
        { key: keys.og, bytes: openGraph, contentType: 'image/jpeg' },
      ])
      : [{ key: keys.video, bytes: await renderVideo(original), contentType: 'video/mp4' }];

    await repo.withOrder(asset.orderId, async (tx) => {
      const current = await repo.find(tx, asset.orderId, assetId);
      if (!current || !isAttached(current.status) || current.processedAt) return;
      // The order lock keeps GC from removing the asset while variants are written.
      for (const { key, bytes, contentType } of variants) {
        await store.put(key, bytes, contentType);
      }
      if (current.replacesId) {
        const previous = await repo.find(tx, current.orderId, current.replacesId);
        if (!previous || previous.status !== 'REPLACING') throw new Error('Replacement slot is no longer reserved');
        await tx.mediaAsset.update({ where: { id: previous.id }, data: { status: 'ORPHANED', orphanedAt: new Date() } });
        await tx.mediaAsset.update({ where: { id: assetId }, data: {
          slotId: previous.slotId ?? previous.id, createdAt: previous.createdAt, replacesId: null, processedAt: new Date(),
        } });
      } else {
        await tx.mediaAsset.update({ where: { id: assetId }, data: { processedAt: new Date() } });
      }
    });
  };
}

export function createMediaWorker(
  redisUrl: string,
  repo: MediaRepo,
  store: ObjectStore,
  enqueue: (assetId: string) => Promise<unknown>,
  logger: FastifyBaseLogger,
) {
  const processAsset = createMediaProcessor(repo, store);
  const cleanup = createMediaCleanup(repo, store);
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const worker = new Worker(mediaQueue, async (job) => {
    const parsed = jobPayload.safeParse({ name: job.name, data: job.data });
    if (!parsed.success) throw new UnrecoverableError('Invalid media job');
    switch (parsed.data.name) {
      case 'process':
        await processAsset(parsed.data.data.assetId);
        break;
      case 'gc':
        await cleanup(new Date());
        break;
      case 'reconcile': {
        let afterId: string | undefined;
        for (;;) {
          const batch = await repo.pendingProcessing(afterId);
          if (!batch.length) break;
          for (const asset of batch) {
            await enqueue(asset.id);
            afterId = asset.id;
          }
        }
        break;
      }
    }
  }, { connection: redis, concurrency: 2 });

  function logError(error: Error) {
    logger.error({ errorName: error.name, errorCode: redisErrorCode(error) }, 'Media worker error');
  }
  redis.on('error', logError);
  worker.on('error', logError);
  worker.on('failed', (job, error) => {
    logger.error({ jobId: job?.id, jobName: job?.name, errorName: error.name }, 'Media job failed');
  });

  return {
    isReady: () => worker.isRunning() && redis.status === 'ready',
    async close() {
      try {
        await worker.close();
      } finally {
        redis.disconnect();
      }
    },
  };
}
