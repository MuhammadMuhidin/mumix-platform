import Image from 'next/image';
import Link from 'next/link';
import { connection } from 'next/server';
import { Navigation } from '@/components/navigation';
import { ScrollReveal } from '@/components/scroll-reveal';
import { storeContact } from '@/lib/store-contact';
import { loadThemeCatalog } from '@/lib/theme-presentation';

export default async function HomePage() {
  await connection();
  const canOrder = Boolean(storeContact());
  const catalog = await loadThemeCatalog();
  const featured = catalog[0];
  const featuredPreviews = [
    { id: 'botanical', variant: 'botanical' },
    { id: 'velvet-rose', variant: 'velvet' },
    { id: 'ivory-studio', variant: 'ivory' },
  ].flatMap(({ id, variant }) => {
    const theme = catalog.find((item) => item.id === id);
    return theme ? [{ ...theme, variant }] : [];
  });

  return (
    <>
      <Navigation current="home" themes={catalog} />
      <ScrollReveal className="mumix-page mumix-home-page">
        <header className="mumix-hero">
          <div className="mumix-hero-copy">
            <span className="mumix-hero-kicker">MUMIX · UNDANGAN DIGITAL</span>
            <h1>Undangan pernikahan <em>digital</em> untuk kisahmu.</h1>
            <p>Bagikan jadwal dan lokasi acara dalam satu tautan. Tamu bisa mengonfirmasi kehadiran dan mengirim ucapan langsung dari undangan.</p>
            <div className="actions mumix-hero-actions">
              <Link className="button mumix-hero-cta" href="/collections">Pilih desain <span aria-hidden="true">→</span></Link>
              {featured && <Link className="mumix-hero-secondary" href={`/demo/${featured.id}`}>Lihat demo undangan <span aria-hidden="true">↗</span></Link>}
            </div>
            <span className="mumix-hero-footnote">Temukan tema yang sesuai dengan ceritamu.</span>
          </div>
          <div className="mumix-hero-photo">
            <Image src="/storefront/wedding-preview.webp" alt="Contoh undangan pernikahan Laras dan Bima di ponsel"
              width={887} height={887} sizes="(max-width: 44rem) 100vw, 50vw" preload />
            <span className="mumix-hero-photo-caption" aria-hidden="true">Satu tautan. Banyak kenangan.</span>
          </div>
        </header>

        <section className="shell mumix-home-feature" aria-labelledby="home-feature-title" data-reveal>
          <div className="mumix-home-feature-copy">
            <span className="mumix-section-eyebrow">Temukan gaya favoritmu</span>
            <h2 id="home-feature-title">Setiap cerita punya <em>suasananya sendiri.</em></h2>
            <p>Jelajahi desain floral, klasik, adat Nusantara, hingga minimalis. Coba demonya sebelum menentukan pilihan.</p>
            <Link className="mumix-text-link" href="/collections">Jelajahi koleksi <span aria-hidden="true">↗</span></Link>
          </div>
          {featuredPreviews.length > 0 && <div className="mumix-feature-gallery" aria-hidden="true">
            {featuredPreviews.map((theme) => <span key={theme.id}
              className={`mumix-feature-preview mumix-feature-preview--${theme.variant}`}>
              <span>{theme.name}</span>
            </span>)}
          </div>}
        </section>

        <section className="shell mumix-home-steps" aria-labelledby="home-steps-title">
          <div className="mumix-section-heading" data-reveal>
            <span className="mumix-section-eyebrow">Mudah dari awal hingga dibagikan</span>
            <h2 id="home-steps-title">Cara membuat undangan</h2>
          </div>
          <ol>
            <li data-reveal><strong>Pilih tema</strong><p>Lihat contoh undangan dan harga tiap tema di koleksi.</p></li>
            {canOrder && <li data-reveal><strong>Pesan lewat WhatsApp</strong><p>Masukkan tema ke keranjang, lalu lanjutkan lewat WhatsApp untuk mengonfirmasi pesanan dan pembayaran.</p></li>}
            <li data-reveal><strong>Lengkapi detail pernikahan</strong><p>Buka pesanan di dashboard untuk mengisi nama mempelai, jadwal, lokasi, serta menambahkan foto atau video.</p></li>
            <li data-reveal><strong>Terbitkan dan bagikan</strong><p>Publikasikan undangan dari dashboard, lalu bagikan tautannya kepada tamu.</p></li>
          </ol>
          {!canOrder && <p>Pemesanan lewat WhatsApp sedang tidak tersedia.</p>}
        </section>

        <section className="shell mumix-home-faq" aria-labelledby="home-faq-title">
          <div className="mumix-section-heading" data-reveal>
            <span className="mumix-section-eyebrow">Informasi untukmu</span>
            <h2 id="home-faq-title">Pertanyaan umum</h2>
          </div>
          <div className="grid">
            <details className="panel" data-reveal>
              <summary>Bisakah saya mencoba desain sebelum memesan?</summary>
              <p>Bisa. Buka kartu tema di <Link href="/collections">koleksi</Link> untuk melihat contoh undangannya.</p>
            </details>
            <details className="panel" data-reveal>
              <summary>Apakah tamu perlu punya akun?</summary>
              <p>Tamu cukup membuka tautan undangan untuk melihat detail acara, mengirim RSVP, dan menulis ucapan.</p>
            </details>
            <details className="panel" data-reveal>
              <summary>Di mana saya melihat respons tamu?</summary>
              <p>Masuk ke dashboard dan buka pesanan untuk melihat daftar RSVP dan ucapan. Pengunjung undangan bisa membaca ucapan tamu.</p>
            </details>
          </div>
        </section>
      </ScrollReveal>
    </>
  );
}
