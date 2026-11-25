import Image from 'next/image';
import Link from 'next/link';
import { ScrollReveal } from '@/components/scroll-reveal';
import { StorefrontOrnaments } from '@/components/storefront-ornaments';
import { storefrontFontClasses } from '@/lib/storefront-fonts';
import { selectFeaturedThemes } from '@/lib/featured-themes';
import { productFeatureGroups, productFeatureLabels, productTerms } from '@/lib/collection-product';
import type { ThemeListing } from '@/themes/presentation';

type FeatureIcon = (typeof productFeatureGroups)[number]['icon'];
const iconPaths: Record<FeatureIcon, string> = {
  profile: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  calendar: 'M5 5h14v16H5z M8 3v4 M16 3v4 M5 10h14 M8 14h3 M8 17h5',
  gallery: 'M4 4h16v16H4z M8 9h.01 M4 17l5-5 4 4 3-3 4 4',
  story: 'M3 5h7a2 2 0 0 1 2 2v14a3 3 0 0 0-3-3H3z M21 5h-7a2 2 0 0 0-2 2v14a3 3 0 0 1 3-3h6z',
  message: 'M4 5h16v12H8l-4 4V5z M8 10h8 M8 14h5',
  dashboard: 'M3 4h18v16H3z M3 9h18 M8 9v11 M12 13h5 M12 16h3',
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
  const featuredPreviews = selectFeaturedThemes(themes);
  const featured = featuredPreviews[0] ?? themes[0];

  return (
    <ScrollReveal className={`mumix-page mumix-home-page ${storefrontFontClasses}`}>
      <header className="mumix-hero">
        <StorefrontOrnaments scene="hero" />
        <div className="mumix-hero-copy">
          <span className="mumix-hero-kicker">MUMIX WEDDING · UNDANGAN DIGITAL</span>
          <h1>Wujudkan momen istimewa, <em>ciptakan peluang baru.</em></h1>
          <p>Undangan pernikahan digital untuk hari bahagiamu maupun usaha jasa undanganmu. Pesan satu atau banyak undangan, kelola semuanya dalam satu akun.</p>
          <div className="actions mumix-hero-actions">
            <Link className="button mumix-hero-cta" href="/collections">Pilih desain <span aria-hidden="true">→</span></Link>
            {featured && <Link className="mumix-hero-secondary" href={`/demo/${featured.id}`}>Lihat demo undangan <span aria-hidden="true">↗</span></Link>}
          </div>
          <div className="mumix-hero-benefits" aria-label="Fitur undangan">
            <span>{productFeatureLabels.rsvp}</span><span>{productFeatureLabels.gallery}</span><span>{productFeatureLabels.maps}</span>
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
              <span className={`mumix-hero-floating-thumb mumix-art--${featuredPreviews[0].id}`} aria-hidden="true" />
              <span className="mumix-hero-floating-copy"><small>Coba tema</small><strong>{featuredPreviews[0].name}</strong></span>
              <span aria-hidden="true">↗</span>
            </Link>
          )}
        </div>
      </header>

      <section className="shell mumix-home-audience" aria-labelledby="home-audience-title" data-reveal>
        <div className="mumix-section-heading">
          <span className="mumix-section-eyebrow">Untuk setiap kebutuhan</span>
          <h2 id="home-audience-title">Satu platform, berbagai kebutuhan.</h2>
        </div>
        <div className="mumix-audience-grid">
          <article>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z"/></svg>
            <h3>Rayakan hari bahagiamu</h3>
            <p>Wujudkan undangan pernikahan impian dengan desain istimewa yang mencerminkan kisah cintamu.</p>
          </article>
          <article>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12h18M10 12v3h4v-3"/></svg>
            <h3>Mulai usaha digitalmu</h3>
            <p>Bantu lebih banyak pasangan mewujudkan undangan impian mereka. Pesan sesuai kebutuhan dan kelola seluruh undangan dalam satu akun.</p>
          </article>
        </div>
        <p className="mumix-audience-note">Tanpa keahlian coding. Tanpa perlu membangun website sendiri.</p>
        <Link className="mumix-text-link" href="/collections">Temukan desain pilihanmu <span aria-hidden="true">↗</span></Link>
      </section>

      <section className="shell mumix-home-feature" aria-labelledby="home-feature-title" data-reveal>
        <StorefrontOrnaments scene="featured" />
        <div className="mumix-home-feature-copy">
          <span className="mumix-section-eyebrow">Koleksi pilihan</span>
          <h2 id="home-feature-title">Setiap cerita punya <em>suasananya sendiri.</em></h2>
          <p>Jelajahi desain floral, klasik, adat Nusantara, hingga minimalis untuk hari istimewamu atau pasangan yang kamu bantu. Coba demonya sebelum menentukan pilihan.</p>
          <Link className="mumix-text-link" href="/collections">Jelajahi semua desain <span aria-hidden="true">↗</span></Link>
        </div>
        {featuredPreviews.length > 0 && (
          <div className="mumix-feature-gallery" aria-label="Pratinjau tema unggulan">
            {featuredPreviews.map(theme => (
              <Link key={theme.id} href={`/demo/${theme.id}`}
                className={`mumix-feature-preview mumix-feature-preview--${theme.variant} mumix-art--${theme.id}`}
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
        <StorefrontOrnaments scene="proof" />
        <div className="shell">
          <div className="mumix-home-proof-heading" data-reveal>
            <span className="mumix-section-eyebrow">Lebih dari undangan</span>
            <h2 id="home-proof-title">Semua detail penting, <em>dalam satu tautan.</em></h2>
            <p>Semua tema mendukung fitur yang sama. Bagian opsional ditampilkan sesuai data yang kamu isi.</p>
          </div>
          <div className="mumix-home-proof-grid">
            {productFeatureGroups.map(feature => (
              <article className="mumix-home-proof-card" key={feature.title} data-reveal>
                <span className="mumix-home-proof-icon"><FeatureIllustration name={feature.icon} /></span>
                <h3>{feature.title}</h3>
                <ul className="mumix-home-proof-features">
                  {feature.features.map(label => <li key={label}>{label}</li>)}
                </ul>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
          <aside className="mumix-home-archive" data-reveal aria-labelledby="home-archive-title">
            <span className="mumix-home-proof-icon">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" /></svg>
            </span>
            <h3 id="home-archive-title">Arsip kenangan pernikahan</h3>
            <p>Meski masa aktif undangan berakhir, seluruh ucapan dan data kehadiran tamu tetap dapat kamu unduh dalam satu file Excel (.xlsx) melalui Riwayat Pesanan.</p>
          </aside>
          <Link className="mumix-home-proof-specs" href="/collections">Lihat koleksi dan detail tema <span aria-hidden="true">↗</span></Link>
        </div>
      </section>

      <section className="shell mumix-home-steps" aria-labelledby="home-steps-title">
        <StorefrontOrnaments scene="steps" />
        <div className="mumix-section-heading" data-reveal>
          <span className="mumix-section-eyebrow">Langkah sederhana</span>
          <h2 id="home-steps-title">Dari pilih desain hingga dibagikan.</h2>
        </div>
        <ol>
          <li data-reveal><strong>Pilih tema</strong><p>Jelajahi koleksi, coba demo, lalu tentukan desain dan jumlah undangan sesuai kebutuhan.</p></li>
          {canOrder && <li data-reveal><strong>Konfirmasi pesanan</strong><p>Lanjutkan lewat WhatsApp. Admin memverifikasi pembayaran dan menyiapkan akun beserta pesanan.</p></li>}
          <li data-reveal><strong>Lengkapi detail acara</strong><p>Masuk ke dashboard untuk mengisi informasi mempelai, lokasi, jadwal, foto, dan video.</p></li>
          <li data-reveal><strong>Terbitkan dan bagikan</strong><p>Terbitkan undangan dari dashboard, lalu bagikan tautannya kepada tamu.</p></li>
        </ol>
        {!canOrder && <p className="mumix-home-order-notice">Pemesanan melalui WhatsApp sedang tidak tersedia.</p>}
      </section>

      <section className="shell mumix-home-faq" aria-labelledby="home-faq-title">
        <StorefrontOrnaments scene="faq" />
        <div className="mumix-section-heading" data-reveal>
          <span className="mumix-section-eyebrow">Informasi untukmu</span>
          <h2 id="home-faq-title">Pertanyaan umum</h2>
        </div>
        <div className="mumix-home-faq-list">
          <details data-reveal>
            <summary>Apakah saya bisa memesan lebih dari satu undangan?</summary>
            <p>Bisa. Pesan beberapa undangan sekaligus dengan desain yang sama maupun berbeda. Setiap pesanan memiliki data dan tautan tersendiri.</p>
          </details>
          <details data-reveal>
            <summary>Apakah saya bisa membuat undangan untuk orang lain?</summary>
            <p>Bisa. Mumix dapat digunakan untuk kebutuhan pribadi, keluarga, maupun usaha jasa undangan digital. Kelola seluruh pesanan dalam satu akun.</p>
          </details>
          <details data-reveal>
            <summary>Apakah saya perlu keahlian teknis untuk membuat undangan?</summary>
            <p>Tidak perlu coding. Pilih desain, lengkapi data, review, dan publikasikan undangan melalui dashboard.</p>
          </details>
          <details data-reveal>
            <summary>Berapa lama masa aktif undangan?</summary>
            <p>{productTerms.activePeriod}</p>
          </details>
          <details data-reveal>
            <summary>Apakah ada biaya tambahan?</summary>
            <p>{productTerms.price}</p>
          </details>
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
            <summary>Apakah ucapan dan data kehadiran tamu bisa diunduh?</summary>
            <p>Bisa. Setelah undangan berstatus EXPIRED, buka detail undangan di Riwayat Pesanan dan pilih Unduh Excel untuk menyimpan seluruh ringkasan, kehadiran, dan ucapan tamu yang tersedia.</p>
          </details>
          <details data-reveal>
            <summary>Apakah undangan bisa diedit setelah diterbitkan?</summary>
            <p>{productTerms.editing} Gunakan Review Undangan untuk memeriksa data sebelum publikasi.</p>
          </details>
          <details data-reveal>
            <summary>Siapa yang menerbitkan undangan?</summary>
            <p>Setelah pesanan disiapkan admin, pelanggan melengkapi datanya dan menerbitkan undangan sendiri melalui dashboard.</p>
          </details>
        </div>
      </section>

      <section className="shell mumix-home-final-cta" aria-labelledby="home-final-title" data-reveal>
        <StorefrontOrnaments scene="final" />
        <span className="mumix-section-eyebrow">Mulai dari desain pilihanmu</span>
        <h2 id="home-final-title">Mulai dari satu undangan, <em>wujudkan banyak kisah.</em></h2>
        <p>Pilih desain untuk hari bahagiamu atau untuk pasangan berikutnya. Pesan sesuai kebutuhan.</p>
        <div className="actions">
          <Link className="button" href="/collections">Lihat koleksi <span aria-hidden="true">→</span></Link>
          {featured && <Link className="mumix-final-secondary" href={`/demo/${featured.id}`}>Coba demo <span aria-hidden="true">↗</span></Link>}
        </div>
      </section>

      <footer className="mumix-home-footer">
        <div className="shell mumix-home-footer-inner">
          <div className="mumix-home-footer-brand">
            <strong>Mumix Wedding</strong>
            <p>Undangan pernikahan digital untuk momen istimewa dan kebutuhan usaha.</p>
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
