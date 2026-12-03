import { notFound } from 'next/navigation';
import { InvitationGuestbook } from '@/components/invitation-guestbook';
import { BackendError, call } from '@/lib/backend';
import { guestbook, slugSyntax } from '@/lib/contracts';
import { personalize, readPublicInvitation } from '@/lib/public-invitation';
import { musicUrl } from '@/lib/music';
import { getTheme, renderTheme } from '@/themes';
import { loadThemePresentation } from '@/lib/theme-presentation';
import { sendRsvp, sendWish } from './actions';

export default async function LiveInvitation({ params, searchParams }: PageProps<'/[slug]'>) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  if (!slugSyntax.safeParse(slug).success) notFound();

  const pageSize = 20;
  const offset = typeof query.halaman === 'string' && /^(?:[0-4]?\d{1,4})$/.test(query.halaman)
    ? Number(query.halaman) * pageSize : 0;
  const result = await Promise.all([
    readPublicInvitation(slug),
    call('invitation', `/${slug}/wishes?offset=${offset}&limit=${pageSize}`, guestbook),
  ]).catch((error: unknown) => {
    if (error instanceof BackendError && error.status === 404) notFound();
    if (error instanceof BackendError && error.status === 410) return null;
    throw error;
  });
  if (!result) return <main className="shell"><h1>Undangan Kedaluwarsa</h1></main>;
  const [invitation, { wishes }] = result;
  const theme = getTheme(invitation.themeId);
  const content = theme?.schema.safeParse(invitation.content);
  if (!theme || !content?.success) throw new Error('Undangan tidak dapat dirender.');
  const { labels } = await loadThemePresentation(invitation.themeId);
  const guestName = personalize(query.to, labels.guestDefaultName);
  const pageHref = (page: number) => `?${new URLSearchParams({ to: guestName, halaman: String(page) })}#ucapan`;
  return renderTheme(invitation.themeId, {
    content: content.data, labels, slug, guestName, initiallyOpen: typeof query.halaman === 'string',
    musicSrc: invitation.musicId ? musicUrl('live', slug, invitation.musicId) : undefined,
    children: <InvitationGuestbook guestName={guestName} labels={labels} wishes={wishes}
      wishAction={sendWish.bind(null, slug)} rsvpAction={sendRsvp.bind(null, slug)}
      previousHref={offset > 0 ? pageHref(offset / pageSize - 1) : undefined}
      nextHref={wishes.length === pageSize ? pageHref(offset / pageSize + 1) : undefined} />,
  });
}
