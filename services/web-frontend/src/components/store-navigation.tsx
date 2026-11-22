'use client';

import Link from 'next/link';
import { useCart } from '@/lib/cart-store';
import type { ThemeListing } from '@/themes/presentation';

const destinations = [
  { id: 'home', label: 'Beranda', href: '/' },
  { id: 'collection', label: 'Koleksi', href: '/collections' },
  { id: 'cart', label: 'Keranjang', href: '/cart' },
  { id: 'login', label: 'Masuk', href: '/dashboard' },
] as const;

type Destination = (typeof destinations)[number]['id'];
const paths = {
  home: 'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  collection: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  cart: 'M2 3h3l3 12h11l3-9H6 M10 21h.01 M18 21h.01',
  login: 'M14 4h6v16h-6 M3 12h12m-4-4 4 4-4 4',
};

function Icon({ name, active = false }: { name: keyof typeof paths; active?: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      className={active ? 'mumix-nav-svg--active' : undefined} strokeWidth={active ? '2.8' : '1.5'}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

function CartIcon({ count }: { count: number }) {
  return (
    <span className="mumix-nav-icon">
      <Icon name="cart" />
      {count > 0 && <span className="mumix-cart-badge" aria-hidden="true">{count}</span>}
    </span>
  );
}

export function StoreNavigation({ current, themes }: { current?: Destination; themes?: ThemeListing[] }) {
  const { count } = useCart(themes);
  const cartLabel = count ? `Keranjang (${count})` : 'Keranjang';

  return (
    <>
      <nav className="actions mumix-nav-desktop" aria-label="Navigasi utama">
        {destinations.map(({ id, label, href }) => (
          <Link key={id} href={href} aria-current={current === id ? 'page' : undefined}>{id === 'cart' ? cartLabel : label}</Link>
        ))}
      </nav>
      <div className="mumix-mobile-header">
        <Link className="mumix-icon-button" href="/cart" aria-label={cartLabel} aria-current={current === 'cart' ? 'page' : undefined}>
          <CartIcon count={count} />
        </Link>
      </div>
      <nav className="mumix-bottom-nav" aria-label="Navigasi bawah">
        {destinations.filter(({ id }) => id !== 'cart').map(({ id, label, href }) => (
          <Link key={id} href={href} aria-current={current === id ? 'page' : undefined}>
            <Icon name={id} active={current === id} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
