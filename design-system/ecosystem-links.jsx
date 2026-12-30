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
    <nav className="mumix-ecosystem-links" aria-label="Tautan produk MUMIX">
      <ul className="mumix-ecosystem-primary">
        <li><Link className="mumix-ecosystem-link" href="/paket">Paket dan harga produk ini</Link></li>
        <li><Link className="mumix-ecosystem-link" href="/faq">Pertanyaan umum produk ini</Link></li>
      </ul>
      <div className="mumix-ecosystem-discovery">
        <p className="mumix-ecosystem-label">Jelajahi produk MUMIX lainnya:</p>
        <div className="mumix-ecosystem-list">
          <ul className="mumix-ecosystem-products">
            {others.map(([, name, href]) => (
              <li key={href}><a className="mumix-ecosystem-link" href={href}>{name}</a></li>
            ))}
          </ul>
          <a className="mumix-ecosystem-link mumix-ecosystem-all" href="https://www.mumix.biz.id/">Semua aplikasi MUMIX</a>
        </div>
      </div>
    </nav>
  );
}
