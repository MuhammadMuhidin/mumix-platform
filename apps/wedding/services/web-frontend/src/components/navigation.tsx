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
    <header data-product="wedding" className={`navigation mumix-navigation mumix-unified-header${area ? ' mumix-dashboard-navigation' : ' mumix-store-navigation ' + storefrontFontClasses}`}><div className="mumix-brand-inner">
      <Link className="mumix-brand mumix-unified-brand" href="/"><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3zM3 6l9 7 9-7"/></svg></span><span className="mumix-unified-word">MUMIX <b>Wedding</b></span></Link>
      {session ? <AccountMenu email={session.user.email} area={area === 'admin' ? 'admin' : 'customer'} />
        : <StoreNavigation current={current} themes={themes} />}
    </div></header>
  );
}
