import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InvitationGuestbook } from '@/components/invitation-guestbook';
import { musicUrl } from '@/lib/music';
import { withDemoEventDates } from '@/lib/demo-event-dates';
import { getTheme, renderTheme } from '@/themes';
import { loadThemeCatalog, loadThemePresentation } from '@/lib/theme-presentation';

async function submitDemo(success: string) {
  'use server';
  return { success };
}

export default async function ThemeDemo({ params }: { params: Promise<{ themeId: string }> }) {
  const { themeId } = await params;
  const theme = getTheme(themeId);
  if (!theme) notFound();
  const catalog = await loadThemeCatalog();
  if (!catalog.some((item) => item.id === themeId)) notFound();
  const presentation = await loadThemePresentation(themeId);
  const content = theme.schema.safeParse(presentation.demoContent);
  if (!content.success) throw new Error('Data demo tema di database tidak sesuai kontrak undangan.');
  const { labels, demoMedia, demoWishes, demoMusicId } = presentation;
  const demoAction = submitDemo.bind(null, labels.demoSuccess);

  return (
    <>
      <nav className="navigation mumix-navigation" aria-label={labels.demoTitle}>
        <Link href="/collections">← {labels.demoBack}</Link>
        <span>{labels.demoTitle} {presentation.theme.name}</span>
      </nav>
      {await renderTheme(themeId, {
        content: withDemoEventDates(content.data), labels, slug: '', guestName: labels.guestDefaultName,
        demoMedia, musicSrc: demoMusicId ? musicUrl('demo', themeId, demoMusicId) : undefined,
        children: <InvitationGuestbook labels={labels} guestName={labels.guestDefaultName}
          wishes={demoWishes} wishAction={demoAction} rsvpAction={demoAction} />,
      })}
    </>
  );
}
