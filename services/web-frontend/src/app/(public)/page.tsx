import { connection } from 'next/server';
import { Catalog } from '@/components/cart';
import { Navigation } from '@/components/navigation';
import { themeCatalog } from '@/themes';

export default async function HomePage() {
  await connection();
  return (
    <>
      <Navigation />
      <main className="shell">
        <header className="store-hero">
          <p className="eyebrow">Koleksi Undangan Digital</p>
          <h1>Undangan Pernikahan</h1>
          <p>Pilih tema, isi cerita dan detail acaramu, lalu bagikan undangan kepada para tamu.</p>
        </header>
        <Catalog themes={themeCatalog} />
      </main>
    </>
  );
}
