import Link from 'next/link';
import type { ReactNode } from 'react';
import { Navigation } from './navigation';
import { ScrollReveal } from './scroll-reveal';
import { AdminSidebar } from './admin-sidebar';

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
        {area === 'admin' ? <AdminSidebar current={current} /> : (
          <aside className="mumix-sidebar">
            <nav aria-label="Bagian dashboard pelanggan">
              {customerLinks.map(({ href, label }) =>
                <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>)}
            </nav>
          </aside>
        )}
        <main className="mumix-dashboard-main">
          <ScrollReveal as="div" className="mumix-dashboard-reveal">{children}</ScrollReveal>
        </main>
      </div>
    </>
  );
}

const statusLabels = { ASSIGNED: 'Draf', LIVE: 'Tayang', EXPIRED: 'Kedaluwarsa' } as const;

export function InvitationStatus({ status }: { status: keyof typeof statusLabels }) {
  return <span className={`mumix-status mumix-status--${status.toLowerCase()}`}>{statusLabels[status]}</span>;
}
