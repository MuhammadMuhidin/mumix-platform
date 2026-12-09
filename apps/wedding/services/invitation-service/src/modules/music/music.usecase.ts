import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '@/shared/http';
import type { createOrderClient } from '@/shared/service-client';
import type { createMusicRepo } from './music.repo';

const invalidCodes = new Set(['MUSIC_FORMAT', 'MUSIC_DURATION', 'MUSIC_DECODE', 'INVALID_MEDIA', 'INVALID_MUSIC']);
const retryableCodes = new Set(['MUSIC_ENCODE', 'MUSIC_TIMEOUT', 'MUSIC_UPLOAD_BUSY', 'MUSIC_SCANNER_UNAVAILABLE']);
const mediaError = z.object({ error: z.object({ code: z.string() }) });

export function createMusicUseCases(
  repo: ReturnType<typeof createMusicRepo>,
  orders: Pick<ReturnType<typeof createOrderClient>, 'listThemeAvailability'>,
  mediaUrl: string,
  mediaToken?: string,
) {
  let uploading = false;
  return {
    listAdmin: repo.listAdmin,
    listCatalog: repo.listCatalog,
    setStatus: repo.setStatus,
    setDemo: repo.setDemo,
    async upload(id: string, title: string, license: string, bytes: Buffer, requestId: string) {
      if (!mediaToken) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Media credential is unavailable');
      // Keep reservation, validation, deletion and confirmation serialized in the single invitation process.
      if (uploading) throw new ApiError(503, 'MUSIC_UPLOAD_BUSY', 'Another music upload is processing');
      uploading = true;
      try {
        const uploadHash = createHash('sha256').update(bytes).digest('hex');
        const status = await repo.reserve({ id, title, license, uploadHash });
        if (status === 'REJECTED') {
          await repo.discardInvalid(id, uploadHash);
          throw new ApiError(422, 'INVALID_MUSIC', 'The MP3 upload was rejected');
        }
        if (status === 'PENDING') {
          const response = await fetch(new URL(`/internal/music/${id}`, mediaUrl), {
            method: 'PUT', redirect: 'error', // Allow the bounded scan, storage calls and all FFmpeg stages to finish (103 s total).
            signal: AbortSignal.timeout(110_000),
            headers: { authorization: `Bearer ${mediaToken}`, 'content-type': 'audio/mpeg', 'x-request-id': requestId },
            body: new Uint8Array(bytes),
          }).catch((error: unknown) => {
            if (error instanceof Error && error.name === 'TimeoutError') {
              throw new ApiError(503, 'MUSIC_TIMEOUT', 'Music processing timed out');
            }
            throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music storage is unavailable');
          });
          if (response.status !== 204) {
            const payload: unknown = await response.json().catch(() => null);
            const parsed = mediaError.safeParse(payload);
            const code = parsed.success ? parsed.data.error.code : '';
            if (response.status === 413) {
              await repo.discardInvalid(id, uploadHash);
              throw new ApiError(413, 'MUSIC_TOO_LARGE', 'MP3 must be at most 5 MiB');
            }
            if (response.status === 422 && invalidCodes.has(code)) {
              await repo.discardInvalid(id, uploadHash);
              throw new ApiError(422, code, 'The MP3 upload failed validation');
            }
            if (response.status === 503 && retryableCodes.has(code)) {
              throw new ApiError(503, code, 'Music processing can be retried');
            }
            throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music storage is unavailable');
          }
          await response.body?.cancel();
        }
        return await repo.confirm(id);
      } finally {
        uploading = false;
      }
    },
    async preview(id: string, role: 'ADMIN' | 'CUSTOMER') {
      const track = await repo.findTrack(id);
      if (!track || (track.status !== 'ACTIVE' && !(role === 'ADMIN' && track.status === 'DRAFT'))) {
        throw new ApiError(404, 'MUSIC_NOT_FOUND', 'Track was not found');
      }
      return { id };
    },
    async demo(themeId: string, id: string, requestId: string) {
      const [theme, availability] = await Promise.all([repo.findDemo(themeId), orders.listThemeAvailability(requestId)]);
      if (theme?.demoMusic?.id !== id || theme.demoMusic.status !== 'ACTIVE'
        || !availability.some((item) => item.themeId === themeId && item.active)) {
        throw new ApiError(404, 'MUSIC_NOT_FOUND', 'Track was not found');
      }
      return { id };
    },
  };
}
