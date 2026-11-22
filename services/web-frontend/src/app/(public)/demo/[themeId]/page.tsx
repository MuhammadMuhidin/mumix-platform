import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InvitationGuestbook } from '@/components/invitation-guestbook';
import { getTheme } from '@/themes';
import type { ThemeContent } from '@/themes/contract';

const bridePhoto = 'd67b3368-f63c-42ce-8e26-9fd491d99984';
const groomPhoto = '13b1fdaf-e864-4e06-9995-fed1afaac326';

const example: ThemeContent = {
  bride: 'Laras',
  groom: 'Bima',
  family: { brideFather: 'Bapak Hendra', brideMother: 'Ibu Ratna', brideChildOrder: 'pertama', groomFather: 'Bapak Ahmad', groomMother: 'Ibu Siti', groomChildOrder: 'kedua' },
  events: [{ title: 'Resepsi', date: '2027-06-12', time: '11:00', venue: 'Taman Laras', address: 'Jakarta' }],
  story: 'Pertemuan pertama\nKami berkenalan lewat teman bersama.\n\nLamaran\nKedua keluarga bertemu untuk merayakan langkah baru kami.',
  gift: { bank: 'Bank Contoh', account: 'Nomor rekening contoh', holder: 'Laras & Bima' },
  bridePhoto,
  groomPhoto,
  media: [
    { id: 'b62c54a4-ced0-48f0-b987-d2662b50efd4', kind: 'PHOTO' },
    { id: bridePhoto, kind: 'PHOTO' },
    { id: groomPhoto, kind: 'PHOTO' },
  ],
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
      {theme.render({ content: example, slug: '', guestName: 'Tamu Undangan',
        demoMedia: {
          'b62c54a4-ced0-48f0-b987-d2662b50efd4': '/storefront/wedding-flowers.webp',
          [bridePhoto]: '/storefront/demo-laras.webp',
          [groomPhoto]: '/storefront/demo-bima.webp',
        },
        children: <InvitationGuestbook guestName="Tamu Undangan"
          wishes={[{ id: 'sample', name: 'Nara', message: 'Selamat berbahagia, Laras dan Bima!', createdAt: '2026-11-22T00:40:00Z' }]}
          wishAction={submitDemo} rsvpAction={submitDemo} /> })}
    </>
  );
}
