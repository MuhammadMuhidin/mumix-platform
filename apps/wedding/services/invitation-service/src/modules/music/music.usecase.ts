import { createHash } from 'node:crypto';
import { ApiError } from '@/shared/http';
import type { createOrderClient } from '@/shared/service-client';
import type { createMusicRepo } from './music.repo';

export function createMusicUseCases(
  repo: ReturnType<typeof createMusicRepo>,
  orders: Pick<ReturnType<typeof createOrderClient>, 'listThemeAvailability'>,
  mediaUrl: string,
  mediaToken?: string,
) {
  return {
    listAdmin: repo.listAdmin,
    listCatalog: repo.listCatalog,
    setStatus: repo.setStatus,
    setDemo: repo.setDemo,
    async upload(id: string, title: string, license: string, bytes: Buffer, requestId: string) {
      if (!mediaToken) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Media credential is unavailable');
      const uploadHash = createHash('sha256').update(bytes).digest('hex');
      const status = await repo.reserve({ id, title, license, uploadHash });
      const invalidMusic = new ApiError(422, 'INVALID_MUSIC', 'MP3 must be readable and at most five minutes');
      if (status === 'REJECTED') throw invalidMusic;
      if (status === 'PENDING') {
        const response = await fetch(new URL(`/internal/music/${id}`, mediaUrl), {
          method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(35_000),
          headers: { authorization: `Bearer ${mediaToken}`, 'content-type': 'audio/mpeg', 'x-request-id': requestId },
          body: new Uint8Array(bytes),
        }).catch(() => { throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music storage is unavailable'); });
        await response.body?.cancel();
        if (response.status === 422) {
          await repo.reject(id);
          throw invalidMusic;
        }
        if (!response.ok) throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Music storage is unavailable');
      }
      return repo.confirm(id);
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
