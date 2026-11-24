import { DEMO_COVER_MEDIA_ID } from './demo-photo-ids';
import type { InvitationProps } from './invitation';

/** DEMO uses its dedicated asset. LIVE uses the first customer gallery photo
 * that is not an individual profile portrait, never a demo asset or video. */
export function resolveCoverImage({ content, demoMedia, slug }: Pick<InvitationProps, 'content' | 'demoMedia' | 'slug'>): string | undefined {
  if (demoMedia) return demoMedia[DEMO_COVER_MEDIA_ID];
  if (!slug) return undefined;
  const photo = content.media.find(({ id, kind }) =>
    kind === 'PHOTO' && id !== content.bridePhoto && id !== content.groomPhoto);
  return photo ? `/api/media/${slug}/${photo.id}` : undefined;
}
