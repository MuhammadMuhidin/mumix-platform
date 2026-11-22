import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InvitationGuestbook } from '@/components/invitation-guestbook';
import { getTheme } from '@/themes';
import type { ThemeContent } from '@/themes/contract';

const example: ThemeContent = {
  bride: 'Laras',
  groom: 'Bima',
  family: { brideFather: 'Bapak Hendra', brideMother: 'Ibu Ratna', brideChildOrder: 'pertama', groomFather: 'Bapak Ahmad', groomMother: 'Ibu Siti', groomChildOrder: 'kedua' },
  events: [{ title: 'Resepsi', date: '2027-06-12', time: '11:00', venue: 'Taman Laras', address: 'Jakarta' }],
  story: 'Pertemuan pertama\nKami berkenalan lewat teman bersama.\n\nLamaran\nKedua keluarga bertemu untuk merayakan langkah baru kami.',
  gift: { bank: 'Bank Contoh', account: 'Nomor rekening contoh', holder: 'Laras & Bima' },
  media: [{ id: 'b62c54a4-ced0-48f0-b987-d2662b50efd4', kind: 'PHOTO' }],
};

async function submitDemo() {
  'use server';
  return { success: 'Ini demo. Respons Anda tidak disimpan.' };
}

export default async function ThemeDemo({ params }: { params: Promise<{ themeId: string }> }) {
  const theme = getTheme((await params).themeId);
  if (!theme) notFound();

  return (
    <>
      <nav className="navigation mumix-navigation" aria-label="Navigasi demo">
        <Link href="/collections">← Kembali ke koleksi</Link>
        <span>Demo {theme.name}</span>
      </nav>
      {theme.render({ content: example, slug: '', guestName: 'Tamu Undangan', demoMedia: { 'b62c54a4-ced0-48f0-b987-d2662b50efd4': '/storefront/wedding-flowers.webp' },
        children: <InvitationGuestbook guestName="Tamu Undangan"
          wishes={[{ id: 'sample', name: 'Nara', message: 'Selamat berbahagia, Laras dan Bima!', createdAt: '2026-11-22T00:40:00Z' }]}
          wishAction={submitDemo} rsvpAction={submitDemo} /> })}
    </>
  );
}
