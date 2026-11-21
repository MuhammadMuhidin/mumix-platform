import Link from 'next/link';
import type { ReactNode } from 'react';
import { Navigation } from './navigation';

const adminLinks = [
  { href: '#pelanggan', label: 'Pelanggan' },
  { href: '#penetapan-tema', label: 'Penetapan tema' },
  { href: '#pantau-undangan', label: 'Pantau undangan' },
];
const customerLinks = [{ href: '/dashboard', label: 'Pesanan Saya' }];

export function DashboardLayout({ area, children }: { area: 'admin' | 'customer'; children: ReactNode }) {
  return (
    <>
      <Navigation area={area} />
      <div className={`mumix-page mumix-dashboard mumix-dashboard--${area}`}>
        <aside className="mumix-sidebar">
          <nav aria-label={area === 'admin' ? 'Bagian dashboard admin' : 'Bagian dashboard pelanggan'}>
            {(area === 'admin' ? adminLinks : customerLinks).map(({ href, label }) =>
              <Link key={href} href={href}>{label}</Link>)}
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
