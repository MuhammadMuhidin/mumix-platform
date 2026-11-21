import Image from 'next/image';
import Link from 'next/link';
import { connection } from 'next/server';
import { Navigation } from '@/components/navigation';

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
              <Link className="button" href="/collections">Pilih desain <span aria-hidden="true">→</span></Link>
              <Link href="/demo/botanical">Lihat demo</Link>
            </div>
          </div>
          <div className="mumix-hero-photo">
            <Image src="/storefront/wedding-preview.webp" alt="Contoh undangan pernikahan Laras dan Bima di ponsel"
              width={887} height={887} sizes="(max-width: 44rem) 100vw, 50vw" preload />
          </div>
        </header>
        <section className="shell mumix-home-steps" aria-labelledby="home-steps-title">
          <h2 id="home-steps-title">Dari pilih desain hingga siap dibagikan</h2>
          <ol>
            <li><strong>Pilih tema</strong><p>Lihat demo dan temukan desain untuk pernikahanmu.</p></li>
            <li><strong>Pesan lewat WhatsApp</strong><p>Tim kami akan mengonfirmasi pilihan dan pembayaranmu.</p></li>
            <li><strong>Siapkan undangan</strong><p>Lengkapi detail acara dari akunmu, lalu bagikan tautannya ke tamu.</p></li>
          </ol>
        </section>
      </main>
    </>
  );
}
