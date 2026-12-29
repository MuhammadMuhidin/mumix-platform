import Link from 'next/link';

const products = [
  ['cash', 'Mumix Kas', 'https://kas.mumix.biz.id/'],
  ['order', 'Mumix Resto', 'https://resto.mumix.biz.id/'],
  ['booking', 'Mumix Reservasi', 'https://booking.mumix.biz.id/'],
  ['kos', 'Mumix Kos', 'https://kos.mumix.biz.id/'],
  ['laundry', 'Mumix Laundry', 'https://laundry.mumix.biz.id/'],
  ['absen', 'Mumix Absen', 'https://absen.mumix.biz.id/'],
];

/** @param {{ current?: 'cash' | 'order' | 'booking' | 'kos' | 'laundry' | 'absen' | null }} props */
export default function EcosystemLinks({ current = null }) {
  const others = products.filter(([id]) => id !== current);
  return (
    <nav className="mumix-ecosystem-links" aria-label="Produk MUMIX lainnya">
      <p>
        <Link className="mumix-ecosystem-link" href="/paket">Paket dan harga produk ini</Link>
        {' · '}
        <Link className="mumix-ecosystem-link" href="/faq">Pertanyaan umum produk ini</Link>
      </p>
      <p>
        <strong>Jelajahi produk MUMIX lainnya:</strong>{' '}
        {others.map(([, name, href], index) => (
          <span key={href}>
            {index > 0 && ' · '}
            <a className="mumix-ecosystem-link" href={href}>{name}</a>
          </span>
        ))}
        {' · '}
        <a className="mumix-ecosystem-link" href="https://www.mumix.biz.id/">Semua aplikasi MUMIX</a>
      </p>
    </nav>
  );
}
