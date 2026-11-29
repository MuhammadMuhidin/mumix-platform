import { randomUUID } from 'node:crypto';
import type { MediaAsset, Prisma } from '@/generated/prisma/client';
import { ApiError } from '@/shared/http';
import type { createOrderGuard, MediaAccess } from '@/shared/order-client';
import type { ObjectStore } from '@/shared/storage';
import type { createMediaRepo } from './media.repo';

const day = 24 * 60 * 60 * 1000;
const photoLimit = 5 * 1024 * 1024;
const videoLimit = 50 * 1024 * 1024;

interface Upload {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'video/mp4';
  sizeBytes: number;
  replacesId?: string;
}

export function mediaKeys({ orderId, id }: Pick<MediaAsset, 'orderId' | 'id'>) {
  const path = `orders/${orderId}/${id}`;
  return {
    staging: `staging/${path}`,
    original: `${path}/original`,
    webp: `${path}/photo.webp`,
    og: `${path}/og.jpg`,
    video: `${path}/video.mp4`,
  };
}

function view(asset: MediaAsset) {
  const keys = mediaKeys(asset);
  return {
    id: asset.slotId ?? asset.id,
    replacing: asset.status === 'REPLACING',
    orderId: asset.orderId,
    kind: asset.kind,
    status: asset.status === 'REPLACING' ? 'ATTACHED' as const : asset.status,
    contentType: asset.contentType,
    sizeBytes: asset.sizeBytes,
    variants: asset.processedAt && (asset.kind === 'PHOTO'
      ? { webp: keys.webp, openGraph: keys.og }
      : { video: keys.video }),
  };
}

async function restorePrevious(tx: Prisma.TransactionClient, asset: MediaAsset) {
  if (asset.replacesId) {
    await tx.mediaAsset.update({
      where: { id: asset.replacesId, status: 'REPLACING' },
      data: { status: 'ATTACHED' },
    });
  }
}

export function createMediaUseCases(
  repo: ReturnType<typeof createMediaRepo>,
  store: ObjectStore,
  checkOrder: ReturnType<typeof createOrderGuard>,
  validateUpload: (bytes: Buffer, contentType: string) => Promise<void>,
  publishInvitation?: (access: MediaAccess, invitationVersion: number) => Promise<unknown>,
) {
  return {
    async list(access: MediaAccess) {
      await checkOrder(access);
      return (await repo.listAttached(access.orderId)).map(view);
    },
    publish(access: MediaAccess, invitationVersion: number, revisions: string[]) {
      return repo.withOrder(access.orderId, async (tx) => {
        await checkOrder(access, true);
        const assets = await tx.mediaAsset.findMany({ where: { orderId: access.orderId, status: { in: ['PENDING', 'ATTACHED', 'REPLACING'] } } });
        if (assets.some(item => item.status !== 'ATTACHED' || !item.processedAt || item.replacesId)) {
          throw new ApiError(409, 'MEDIA_NOT_READY', 'Media is still processing');
        }
        const current = assets.map(item => {
          const keys = mediaKeys(item);
          return item.kind === 'PHOTO' ? keys.webp : keys.video;
        }).sort();
        if (JSON.stringify(current) !== JSON.stringify([...revisions].sort())) {
          throw new ApiError(409, 'REVIEW_CHANGED', 'Media changed since review');
        }
        if (!publishInvitation) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Publication coordinator is unavailable');
        // Keep the per-order media lock until the authoritative invitation transition completes.
        return publishInvitation(access, invitationVersion);
      });
    },
    async resolveDownload(orderId: string, id: string) {
      const asset = await repo.resolveSlot(orderId, id);
      if (!asset || asset.orderId !== orderId || !['ATTACHED', 'REPLACING'].includes(asset.status)) {
        throw new ApiError(404, 'MEDIA_NOT_FOUND', 'Media was not found');
      }
      const keys = mediaKeys(asset);
      if (!asset.processedAt) throw new ApiError(503, 'MEDIA_PROCESSING', 'Media is still being processed');
      const key = asset.kind === 'PHOTO' ? keys.webp : keys.video;
      return store.presignDownload(key);
    },
    reserve(access: MediaAccess, upload: Upload) {
      const { orderId } = access;
      const kind = upload.contentType === 'video/mp4' ? 'VIDEO' : 'PHOTO';
      if (upload.sizeBytes > (kind === 'VIDEO' ? videoLimit : photoLimit)) {
        throw new ApiError(413, 'MEDIA_TOO_LARGE', 'Upload exceeds the limit for this media type');
      }

      return repo.withOrder(orderId, async (tx) => {
        await checkOrder(access, true);
        let previousId: string | undefined;
        if (upload.replacesId) {
          const previous = await repo.findSlot(tx, orderId, upload.replacesId);
          if (!previous || previous.status !== 'ATTACHED' || previous.kind !== kind) {
            throw new ApiError(409, 'INVALID_REPLACEMENT', 'Replacement requires an attached asset of the same kind');
          }
          previousId = previous.id;
          // The new PENDING row reserves this slot while the old file remains available.
          await tx.mediaAsset.update({ where: { id: previous.id }, data: { status: 'REPLACING' } });
        }

        const used = await repo.quotaUsed(tx, orderId, kind);
        if (used >= (kind === 'VIDEO' ? 1 : 13)) {
          throw new ApiError(409, 'MEDIA_QUOTA_EXCEEDED', 'Order media quota has been reached');
        }

        const id = randomUUID();
        const put = await store.presign(mediaKeys({ orderId, id }).staging, upload.contentType, upload.sizeBytes);
        const asset = await tx.mediaAsset.create({
          data: { id, orderId, kind, contentType: upload.contentType, sizeBytes: upload.sizeBytes, replacesId: previousId },
        });
        return { asset: view(asset), upload: put };
      });
    },
    confirm(access: MediaAccess, id: string) {
      return repo.withOrder(access.orderId, async (tx) => {
        await checkOrder(access, true);
        const asset = await repo.find(tx, access.orderId, id);
        if (!asset || asset.status === 'ORPHANED') throw new ApiError(404, 'MEDIA_NOT_FOUND', 'Media was not found');
        if (asset.status !== 'PENDING') return view(asset);
        if (asset.createdAt.getTime() < Date.now() - day) {
          throw new ApiError(410, 'UPLOAD_EXPIRED', 'Upload reservation has expired');
        }

        const keys = mediaKeys(asset);
        const bytes = await store.readUpload(keys.staging, asset.contentType, asset.sizeBytes);
        await validateUpload(bytes, asset.contentType);
        await store.put(keys.original, bytes, asset.contentType).catch(() => {
          throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Media storage is unavailable');
        });
        // Preserve the old slot until the worker has stored every new variant.
        await checkOrder(access, true);
        const updated = await tx.mediaAsset.update({
          where: { id },
          data: { status: 'ATTACHED' },
        });
        return view(updated);
      });
    },
    remove(access: MediaAccess, id: string) {
      return repo.withOrder(access.orderId, async (tx) => {
        await checkOrder(access, true);
        const asset = await repo.find(tx, access.orderId, id);
        if (!asset) throw new ApiError(404, 'MEDIA_NOT_FOUND', 'Media was not found');
        if (asset.status === 'ORPHANED') return;
        if (asset.status !== 'PENDING') {
          throw new ApiError(409, 'ATTACHED_MEDIA', 'Attached media is protected from deletion');
        }

        await tx.mediaAsset.update({
          where: { id },
          data: { status: 'ORPHANED', orphanedAt: new Date(), replacesId: null },
        });
        await restorePrevious(tx, asset);
      });
    },
  };
}

export function createMediaCleanup(repo: ReturnType<typeof createMediaRepo>, store: ObjectStore) {
  return async (now: Date) => {
    const pendingBefore = new Date(now.getTime() - day);
    const orphanedBefore = new Date(now.getTime() - 7 * day);
    let afterId: string | undefined;
    const failures: unknown[] = [];
    for (;;) {
      const batch = await repo.cleanupCandidates(pendingBefore, orphanedBefore, afterId);
      if (!batch.length) break;
      for (const candidate of batch) {
        await repo.withOrder(candidate.orderId, async (tx) => {
          const asset = await repo.find(tx, candidate.orderId, candidate.id);
          if (!asset) return;

          const keys = mediaKeys(asset);
          const stalePending = (asset.status === 'PENDING' || (asset.status === 'ATTACHED' && asset.replacesId && !asset.processedAt)) && asset.createdAt < pendingBefore;
          const staleOrphan = asset.status === 'ORPHANED' && asset.orphanedAt && asset.orphanedAt < orphanedBefore;
          if (stalePending || staleOrphan) {
            await store.remove(Object.values(keys));
            await tx.mediaAsset.delete({ where: { id: asset.id } });
            await restorePrevious(tx, asset);
          } else if ((asset.status === 'ATTACHED' || asset.status === 'REPLACING')
            && !asset.stagingDeletedAt && asset.createdAt < pendingBefore) {
            await store.remove([keys.staging]);
            await tx.mediaAsset.update({ where: { id: asset.id }, data: { stagingDeletedAt: now } });
          }
        }).catch((error: unknown) => { failures.push(error); });
        afterId = candidate.id;
      }
    }
    if (failures.length) throw new AggregateError(failures, 'Some media could not be collected');
  };
}
