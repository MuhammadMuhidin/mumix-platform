import Link from 'next/link';

const products = [
  ['Mumix Kas', 'https://kas.mumix.biz.id/'],
  ['Mumix Resto', 'https://resto.mumix.biz.id/'],
  ['Mumix Reservasi', 'https://booking.mumix.biz.id/'],
  ['Mumix Kos', 'https://kos.mumix.biz.id/'],
  ['Mumix Laundry', 'https://laundry.mumix.biz.id/'],
  ['Mumix Absen', 'https://absen.mumix.biz.id/'],
];

export default function EcosystemLinks() {
  return (
    <nav className="mumix-ecosystem-links" aria-label="Produk MUMIX lainnya">
      <p>
        <Link href="/paket">Paket dan harga produk ini</Link>
        {' · '}
        <Link href="/faq">Pertanyaan umum produk ini</Link>
      </p>
      <p>
        <strong>Jelajahi produk MUMIX lainnya:</strong>{' '}
        {products.map(([name, href], index) => (
          <span key={href}>
            {index > 0 && ' · '}
            <a href={href}>{name}</a>
          </span>
        ))}
        {' · '}
        <a href="https://www.mumix.biz.id/">Semua aplikasi MUMIX</a>
      </p>
    </nav>
  );
}
