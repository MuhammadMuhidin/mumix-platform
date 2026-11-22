import Link from 'next/link';
import type { ReactNode } from 'react';
import { Navigation } from './navigation';

const adminLinks = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin?panel=pelanggan', label: 'Data Pelanggan' },
  { href: '/admin?panel=tema', label: 'Penetapan Tema' },
  { href: '/admin?panel=undangan', label: 'Pantau Undangan' },
];
const customerLinks = [
  { href: '/dashboard', label: 'Pesanan Saya' },
  { href: '/dashboard?panel=riwayat', label: 'Riwayat Pesanan' },
];

export function DashboardLayout({ area, current, children }: {
  area: 'admin' | 'customer';
  current?: string;
  children: ReactNode;
}) {
  return (
    <>
      <Navigation area={area} />
      <div className={`mumix-page mumix-dashboard mumix-dashboard--${area}`}>
        <aside className="mumix-sidebar">
          <nav aria-label={area === 'admin' ? 'Bagian dashboard admin' : 'Bagian dashboard pelanggan'}>
            {(area === 'admin' ? adminLinks : customerLinks).map(({ href, label }) =>
              <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>)}
          </nav>
        </aside>
        <main className="mumix-dashboard-main">{children}</main>
      </div>
    </>
  );
}

const statusLabels = { ASSIGNED: 'Draf', LIVE: 'Tayang', EXPIRED: 'Kedaluwarsa' } as const;

export function InvitationStatus({ status }: { status: keyof typeof statusLabels }) {
  return <span className={`mumix-status mumix-status--${status.toLowerCase()}`}>{statusLabels[status]}</span>;
}
