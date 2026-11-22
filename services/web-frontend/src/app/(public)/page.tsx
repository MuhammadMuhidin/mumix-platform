import Image from 'next/image';
import Link from 'next/link';
import { connection } from 'next/server';
import { Navigation } from '@/components/navigation';
import { storeContact } from '@/lib/store-contact';

export default async function HomePage() {
  await connection();
  const canOrder = Boolean(storeContact());
  return (
    <>
      <Navigation current="home" />
      <main className="mumix-page">
        <header className="mumix-hero">
          <div className="mumix-hero-copy">
            <h1>Undangan pernikahan digital</h1>
            <p>Bagikan jadwal dan lokasi acara dalam satu tautan. Tamu bisa mengonfirmasi kehadiran dan mengirim ucapan langsung dari undangan.</p>
            <div className="actions">
              <Link className="button" href="/collections">Pilih desain <span aria-hidden="true">→</span></Link>
              <Link href="/demo/botanical">Lihat demo undangan</Link>
            </div>
          </div>
          <div className="mumix-hero-photo">
            <Image src="/storefront/wedding-preview.webp" alt="Contoh undangan pernikahan Laras dan Bima di ponsel"
              width={887} height={887} sizes="(max-width: 44rem) 100vw, 50vw" preload />
          </div>
        </header>
        <section className="shell mumix-home-steps" aria-labelledby="home-steps-title">
          <h2 id="home-steps-title">Cara membuat undangan</h2>
          <ol>
            <li><strong>Pilih tema</strong><p>Lihat contoh undangan dan harga tiap tema di koleksi.</p></li>
            {canOrder && <li><strong>Pesan lewat WhatsApp</strong><p>Masukkan tema ke keranjang, lalu lanjutkan lewat WhatsApp untuk mengonfirmasi pesanan dan pembayaran.</p></li>}
            <li><strong>Lengkapi detail pernikahan</strong><p>Buka pesanan di dashboard untuk mengisi nama mempelai, jadwal, lokasi, serta menambahkan foto atau video.</p></li>
            <li><strong>Terbitkan dan bagikan</strong><p>Publikasikan undangan dari dashboard, lalu bagikan tautannya kepada tamu.</p></li>
          </ol>
          {!canOrder && <p>Pemesanan lewat WhatsApp sedang tidak tersedia.</p>}
        </section>
        <section className="shell" aria-labelledby="home-faq-title">
          <h2 id="home-faq-title">Pertanyaan umum</h2>
          <div className="grid">
            <details className="panel">
              <summary>Bisakah saya mencoba desain sebelum memesan?</summary>
              <p>Bisa. Buka kartu tema di <Link href="/collections">koleksi</Link> untuk melihat contoh undangannya.</p>
            </details>
            <details className="panel">
              <summary>Apakah tamu perlu punya akun?</summary>
              <p>Tamu cukup membuka tautan undangan untuk melihat detail acara, mengirim RSVP, dan menulis ucapan.</p>
            </details>
            <details className="panel">
              <summary>Di mana saya melihat respons tamu?</summary>
              <p>Masuk ke dashboard dan buka pesanan untuk melihat daftar RSVP dan ucapan. Pengunjung undangan bisa membaca ucapan tamu.</p>
            </details>
          </div>
        </section>
      </main>
    </>
  );
}
