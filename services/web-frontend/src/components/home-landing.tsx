import Image from 'next/image';
import Link from 'next/link';
import { ScrollReveal } from '@/components/scroll-reveal';
import { storefrontFontClasses } from '@/lib/storefront-fonts';
import type { ThemeListing } from '@/themes/presentation';

const featuredThemeAssets = [
  { id: 'botanical', variant: 'botanical', image: '/storefront/wedding-flowers.webp' },
  { id: 'velvet-rose', variant: 'velvet', image: '/storefront/velvet-rose.webp' },
  { id: 'ivory-studio', variant: 'ivory', image: '/storefront/ivory-studio.webp' },
] as const;

const features = [
  {
    icon: 'calendar',
    title: 'Detail acara',
    description: 'Jadwal dan lokasi acara tersedia dalam satu tautan undangan.',
  },
  {
    icon: 'people',
    title: 'Konfirmasi kehadiran',
    description: 'Tamu dapat mengisi RSVP. Responsnya bisa dilihat di dashboard.',
  },
  {
    icon: 'gallery',
    title: 'Galeri foto & video',
    description: 'Bagikan momen bersama melalui galeri di undangan.',
  },
  {
    icon: 'message',
    title: 'Ucapan tamu',
    description: 'Tamu bisa menuliskan doa dan ucapan langsung dari undangan.',
  },
] as const;

type FeatureIcon = (typeof features)[number]['icon'];
const iconPaths: Record<FeatureIcon, string> = {
  calendar: 'M5 5h14v16H5z M8 3v4 M16 3v4 M5 10h14 M8 14h3 M8 17h5',
  people: 'M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M18 8a3 3 0 0 1 0 6 M20 20v-2a4 4 0 0 0-3-3.87',
  gallery: 'M4 4h16v16H4z M8 9h.01 M4 17l5-5 4 4 3-3 4 4',
  message: 'M4 5h16v12H8l-4 4V5z M8 10h8 M8 14h5',
};

function FeatureIllustration({ name }: { name: FeatureIcon }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={iconPaths[name]} />
    </svg>
  );
}

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
});

export function HomeLanding({
  themes,
  canOrder,
  contactUrl,
}: {
  themes: ThemeListing[];
  canOrder: boolean;
  contactUrl?: string;
}) {
  // Only active themes returned by the catalog service can be linked or featured.
  const featuredPreviews = featuredThemeAssets.flatMap(({ id, variant, image }) => {
    const theme = themes.find(item => item.id === id);
    return theme ? [{ ...theme, variant, image }] : [];
  });
  const featured = featuredPreviews[0] ?? themes[0];

  return (
    <ScrollReveal className={`mumix-page mumix-home-page ${storefrontFontClasses}`}>
      <header className="mumix-hero">
        <div className="mumix-hero-copy">
          <span className="mumix-hero-kicker">MUMIX · UNDANGAN DIGITAL</span>
          <h1>Undangan pernikahan <em>digital</em> untuk kisahmu.</h1>
          <p>Bagikan jadwal dan lokasi acara dalam satu tautan. Tamu bisa mengonfirmasi kehadiran dan mengirim ucapan langsung dari undangan.</p>
          <div className="actions mumix-hero-actions">
            <Link className="button mumix-hero-cta" href="/collections">Pilih desain <span aria-hidden="true">→</span></Link>
            {featured && <Link className="mumix-hero-secondary" href={`/demo/${featured.id}`}>Lihat demo undangan <span aria-hidden="true">↗</span></Link>}
          </div>
          <div className="mumix-hero-benefits" aria-label="Fitur undangan">
            <span>RSVP tamu</span><span>Galeri foto</span><span>Lokasi acara</span>
          </div>
        </div>
        <div className="mumix-hero-photo">
          <span className="mumix-hero-orbit" aria-hidden="true" />
          <Image src="/storefront/wedding-preview.webp"
            alt="Pratinjau undangan pernikahan digital di layar ponsel"
            width={887} height={887} sizes="(max-width: 44rem) 100vw, 50vw" preload />
          {featuredPreviews.length > 0 && (
            <Link className="mumix-hero-floating-link" href={`/demo/${featuredPreviews[0].id}`}
              aria-label={`Coba demo ${featuredPreviews[0].name}`}>
              <span className="mumix-hero-floating-thumb">
                <Image src={featuredPreviews[0].image} width={90} height={90} sizes="90px"
                  alt="" loading="lazy" />
              </span>
              <span className="mumix-hero-floating-copy"><small>Coba tema</small><strong>{featuredPreviews[0].name}</strong></span>
              <span aria-hidden="true">↗</span>
            </Link>
          )}
        </div>
      </header>

      <section className="shell mumix-home-feature" aria-labelledby="home-feature-title" data-reveal>
        <div className="mumix-home-feature-copy">
          <span className="mumix-section-eyebrow">Koleksi pilihan</span>
          <h2 id="home-feature-title">Setiap cerita punya <em>suasananya sendiri.</em></h2>
          <p>Jelajahi desain floral, klasik, adat Nusantara, hingga minimalis. Lihat tampilan demonya sebelum menentukan pilihan.</p>
          <Link className="mumix-text-link" href="/collections">Jelajahi semua desain <span aria-hidden="true">↗</span></Link>
        </div>
        {featuredPreviews.length > 0 && (
          <div className="mumix-feature-gallery" aria-label="Pratinjau tema unggulan">
            {featuredPreviews.map(theme => (
              <Link key={theme.id} href={`/demo/${theme.id}`}
                className={`mumix-feature-preview mumix-feature-preview--${theme.variant}`}
                aria-label={`Lihat demo ${theme.name}, ${rupiah.format(theme.price)}`}>
                <span className="mumix-feature-preview-content">
                  <strong>{theme.name}</strong>
                  <small>{rupiah.format(theme.price)}</small>
                </span>
                <span className="mumix-feature-preview-arrow" aria-hidden="true">↗</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mumix-home-proof" aria-labelledby="home-proof-title">
        <div className="shell">
          <div className="mumix-home-proof-heading" data-reveal>
            <span className="mumix-section-eyebrow">Lebih dari undangan</span>
            <h2 id="home-proof-title">Semua detail penting, <em>dalam satu tautan.</em></h2>
            <p>Undangan yang praktis dibagikan dan mudah digunakan oleh tamu.</p>
          </div>
          <div className="mumix-home-proof-grid">
            {features.map(feature => (
              <article className="mumix-home-proof-card" key={feature.title} data-reveal>
                <span className="mumix-home-proof-icon"><FeatureIllustration name={feature.icon} /></span>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="shell mumix-home-steps" aria-labelledby="home-steps-title">
        <div className="mumix-section-heading" data-reveal>
          <span className="mumix-section-eyebrow">Langkah sederhana</span>
          <h2 id="home-steps-title">Dari pilih desain hingga dibagikan.</h2>
        </div>
        <ol>
          <li data-reveal><strong>Pilih tema</strong><p>Jelajahi koleksi, bandingkan harga, dan coba demo undangan.</p></li>
          {canOrder && <li data-reveal><strong>Konfirmasi pesanan</strong><p>Lanjutkan lewat WhatsApp. Admin memverifikasi pembayaran dan menyiapkan akun beserta pesanan.</p></li>}
          <li data-reveal><strong>Lengkapi detail acara</strong><p>Masuk ke dashboard untuk mengisi informasi mempelai, lokasi, jadwal, foto, dan video.</p></li>
          <li data-reveal><strong>Terbitkan dan bagikan</strong><p>Terbitkan undangan dari dashboard, lalu bagikan tautannya kepada tamu.</p></li>
        </ol>
        {!canOrder && <p className="mumix-home-order-notice">Pemesanan melalui WhatsApp sedang tidak tersedia.</p>}
      </section>

      <section className="shell mumix-home-faq" aria-labelledby="home-faq-title">
        <div className="mumix-section-heading" data-reveal>
          <span className="mumix-section-eyebrow">Informasi untukmu</span>
          <h2 id="home-faq-title">Pertanyaan umum</h2>
        </div>
        <div className="mumix-home-faq-list">
          <details data-reveal>
            <summary>Bisakah saya mencoba desain sebelum memesan?</summary>
            <p>Bisa. Buka kartu tema di <Link href="/collections">koleksi</Link> untuk melihat contoh undangannya.</p>
          </details>
          <details data-reveal>
            <summary>Apakah tamu perlu punya akun?</summary>
            <p>Tamu cukup membuka tautan undangan untuk melihat detail acara, mengirim RSVP, dan menulis ucapan.</p>
          </details>
          <details data-reveal>
            <summary>Di mana saya melihat respons tamu?</summary>
            <p>Masuk ke dashboard dan buka pesanan untuk melihat daftar RSVP dan ucapan. Pengunjung undangan bisa membaca ucapan tamu.</p>
          </details>
          <details data-reveal>
            <summary>Siapa yang menerbitkan undangan?</summary>
            <p>Setelah pesanan disiapkan admin, pelanggan melengkapi datanya dan menerbitkan undangan sendiri melalui dashboard.</p>
          </details>
        </div>
      </section>

      <section className="shell mumix-home-final-cta" aria-labelledby="home-final-title" data-reveal>
        <span className="mumix-section-eyebrow">Mulai dari desain pilihanmu</span>
        <h2 id="home-final-title">Temukan undangan yang <em>sesuai ceritamu.</em></h2>
        <p>Lihat pilihan tema dan coba demonya sebelum memesan.</p>
        <div className="actions">
          <Link className="button" href="/collections">Lihat koleksi <span aria-hidden="true">→</span></Link>
          {featured && <Link className="mumix-final-secondary" href={`/demo/${featured.id}`}>Coba demo <span aria-hidden="true">↗</span></Link>}
        </div>
      </section>

      <footer className="mumix-home-footer">
        <div className="shell mumix-home-footer-inner">
          <div className="mumix-home-footer-brand">
            <strong>Mumix Store</strong>
            <p>Undangan pernikahan digital untuk hari istimewa.</p>
          </div>
          <nav aria-label="Navigasi footer">
            <Link href="/">Beranda</Link>
            <Link href="/collections">Koleksi</Link>
            <Link href="/cart">Keranjang</Link>
            <Link href="/dashboard">Dashboard</Link>
            {contactUrl && <a href={contactUrl} target="_blank" rel="noopener noreferrer">Hubungi admin <span aria-hidden="true">↗</span></a>}
          </nav>
        </div>
      </footer>
    </ScrollReveal>
  );
}
