import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTheme } from '@/themes';
import type { ThemeContent } from '@/themes/contract';

const example: ThemeContent = {
  bride: 'Laras',
  groom: 'Bima',
  family: { brideFather: 'Bapak Hendra', brideMother: 'Ibu Ratna', brideChildOrder: 'pertama', groomFather: 'Bapak Ahmad', groomMother: 'Ibu Siti', groomChildOrder: 'kedua' },
  events: [{ title: 'Resepsi', date: '2027-06-12', time: '11:00', venue: 'Taman Laras', address: 'Jakarta' }],
  story: '',
  gift: { bank: '', account: '', holder: '' },
  media: [],
};

export default async function ThemeDemo({ params }: { params: Promise<{ themeId: string }> }) {
  const theme = getTheme((await params).themeId);
  if (!theme) notFound();

  return (
    <>
      <nav className="navigation mumix-navigation" aria-label="Navigasi demo">
        <Link href="/collections">← Kembali ke koleksi</Link>
        <span>Demo {theme.name}</span>
      </nav>
      {theme.render({ content: example, slug: '', guestName: 'Tamu Undangan', children: null })}
    </>
  );
}
