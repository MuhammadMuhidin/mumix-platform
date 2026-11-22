import Link from 'next/link';
import { logout } from '@/lib/auth-actions';
import { StoreNavigation } from './store-navigation';
import { storefrontFontClasses } from '@/lib/storefront-fonts';
import type { ThemeListing } from '@/themes/presentation';

export function Navigation({ area, current, themes }: {
  area?: 'admin' | 'customer';
  current?: 'home' | 'collection' | 'cart' | 'login';
  themes?: ThemeListing[];
}) {
  return (
    <header className={`navigation mumix-navigation${area ? '' : ' mumix-store-navigation ' + storefrontFontClasses}`}>
      <Link className="brand mumix-brand" href="/">
        <svg viewBox="0 0 32 24" width="32" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <rect x="1.5" y="2" width="29" height="20" rx="2" />
          <path d="m2 3 14 10L30 3M2 21l9-11m19 11-9-11" />
        </svg>
        Mumix Store
      </Link>
      {area ? (
        <nav className="actions" aria-label="Navigasi utama">
          {area === 'admin' && <Link href="/admin">Admin</Link>}
          <form action={logout}><button type="submit" className="quiet">Keluar</button></form>
        </nav>
      ) : <StoreNavigation current={current} themes={themes} />}
    </header>
  );
}
