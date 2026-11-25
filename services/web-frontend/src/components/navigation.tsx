import Link from 'next/link';
import { requireSession } from '@/lib/session';
import { AccountMenu } from './account-menu';
import { StoreNavigation } from './store-navigation';
import { storefrontFontClasses } from '@/lib/storefront-fonts';
import type { ThemeListing } from '@/themes/presentation';

export async function Navigation({ area, current, themes }: {
  area?: 'admin' | 'customer';
  current?: 'home' | 'collection' | 'cart' | 'login';
  themes?: ThemeListing[];
}) {
  const session = area ? await requireSession(area === 'admin' ? 'ADMIN' : 'CUSTOMER') : null;

  return (
    <header className={`navigation mumix-navigation${area ? ' mumix-dashboard-navigation' : ' mumix-store-navigation ' + storefrontFontClasses}`}>
      <Link className="brand mumix-brand" href="/">
        <svg viewBox="0 0 32 24" width="32" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <rect x="1.5" y="2" width="29" height="20" rx="2" />
          <path d="m2 3 14 10L30 3M2 21l9-11m19 11-9-11" />
        </svg>
        Mumix Wedding
      </Link>
      {session ? <AccountMenu email={session.user.email} area={area === 'admin' ? 'admin' : 'customer'} />
        : <StoreNavigation current={current} themes={themes} />}
    </header>
  );
}
