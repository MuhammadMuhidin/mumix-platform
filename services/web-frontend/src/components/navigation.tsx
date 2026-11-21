import Link from 'next/link';
import { logout } from '@/lib/auth-actions';

export function Navigation({ area, current }: { area?: 'admin' | 'customer'; current?: 'home' | 'cart' | 'login' }) {
  return (
    <nav className={(current || area) ? 'navigation mumix-navigation' : 'navigation'} aria-label="Navigasi utama">
      <Link className="brand mumix-brand" href="/">
        <svg viewBox="0 0 32 24" width="32" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <rect x="1.5" y="2" width="29" height="20" rx="2" />
          <path d="m2 3 14 10L30 3M2 21l9-11m19 11-9-11" />
        </svg>
        Mumix Store
      </Link>
      <div>
        {area ? (
          <><Link href={area === 'admin' ? '/admin' : '/dashboard'}>{area === 'admin' ? 'Admin' : 'Pesanan Saya'}</Link>
            <form action={logout}><button type="submit" className="quiet">Keluar</button></form></>
        ) : (
          <>
            <Link href="/" aria-current={current === 'home' ? 'page' : undefined}>Beranda</Link>
            <Link href="/#koleksi">Koleksi</Link>
            <Link href="/cart" aria-current={current === 'cart' ? 'page' : undefined}>Keranjang</Link>
            <Link href="/dashboard" aria-current={current === 'login' ? 'page' : undefined}>Masuk</Link>
          </>
        )}
      </div>
    </nav>
  );
}
