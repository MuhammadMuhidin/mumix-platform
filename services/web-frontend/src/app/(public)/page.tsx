import Image from 'next/image';
import Link from 'next/link';
import { connection } from 'next/server';
import { Catalog } from '@/components/cart';
import { Navigation } from '@/components/navigation';
import { themeCatalog } from '@/themes';

export default async function HomePage() {
  await connection();
  return (
    <>
      <Navigation current="home" />
      <main className="mumix-page">
        <header className="mumix-hero">
          <div className="mumix-hero-copy">
            <h1>Undangan digital untuk hari bahagiamu</h1>
            <p>Pilih desain dan bagikan undangan pernikahanmu lewat satu tautan.</p>
            <div className="actions">
              <a className="button" href="#koleksi">Pilih desain <span aria-hidden="true">→</span></a>
              <Link href="/demo/botanical">Lihat demo</Link>
            </div>
          </div>
          <div className="mumix-hero-photo">
            <Image src="/storefront/wedding-preview.webp" alt="Contoh undangan pernikahan Laras dan Bima di ponsel"
              width={887} height={887} sizes="(max-width: 44rem) 100vw, 50vw" preload />
          </div>
        </header>
        <Catalog themes={themeCatalog} />
      </main>
    </>
  );
}
