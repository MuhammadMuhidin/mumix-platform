import Link from 'next/link';
import { logout } from '@/lib/auth-actions';

export function Navigation({ area }: { area?: 'admin' | 'customer' }) {
  return (
    <nav className="navigation" aria-label="Navigasi utama">
      <Link className="brand" href="/">Temu Janji</Link>
      <div>
        {area ? (
          <><Link href={area === 'admin' ? '/admin' : '/dashboard'}>{area === 'admin' ? 'Admin' : 'Pesanan Saya'}</Link>
            <form action={logout}><button type="submit" className="quiet">Keluar</button></form></>
        ) : (
          <><Link href="/">Katalog</Link><Link href="/cart">Keranjang</Link><Link href="/dashboard">Pesanan Saya</Link></>
        )}
      </div>
    </nav>
  );
}
