import Link from 'next/link';
import type { ReactNode } from 'react';
import { requireSession } from '@/lib/session';
import { logout } from '@/lib/auth-actions';
import { ScrollReveal } from './scroll-reveal';
import DashboardShell from './dashboard-shell';

const customerLinks = [
  { href: '/dashboard', label: 'Pesanan Saya' },
  { href: '/dashboard?panel=riwayat', label: 'Riwayat Pesanan' },
];

export async function DashboardLayout({ area, current, children }: {
  area: 'admin' | 'customer';
  current?: string;
  children: ReactNode;
}) {
  const session = await requireSession(area === 'admin' ? 'ADMIN' : 'CUSTOMER');
  const links = area === 'admin' ? [{href:'/admin',label:'Dashboard'},{href:'/admin?panel=pelanggan',label:'Data Pelanggan'},{href:'/admin?panel=tema',label:'Penetapan Tema'},{href:'/admin?panel=data-tema',label:'Data Tema'},{href:'/admin?panel=musik',label:'Pustaka Musik'},{href:'/admin?panel=undangan',label:'Pantau Undangan'}] : customerLinks;
  const navigation = <nav aria-label={area === 'admin' ? 'Bagian dashboard admin' : 'Bagian dashboard pelanggan'}>{links.map(({ href, label }) => <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>)}</nav>;
  return <DashboardShell product="Wedding" role={area === 'admin' ? 'Administrator' : 'Pelanggan'} identity={session.user.email} navigation={navigation} account={<>{area === "admin" && process.env.ADMIN_SSO_ENABLED === "1" && <Link href="https://auth.mumix.biz.id/portal" prefetch={false}>Portal admin MUMIX</Link>}<Link href={area === 'admin' ? '/admin/change-password' : '/dashboard/change-password'}>Ganti kata sandi</Link><form action={logout.bind(null, area === 'admin' ? 'ADMIN' : 'CUSTOMER')}><button type="submit">Keluar</button></form></>}><div className={`mumix-page mumix-dashboard mumix-dashboard--${area}`}><main className="mumix-dashboard-main"><ScrollReveal as="div" className="mumix-dashboard-reveal">{children}</ScrollReveal></main></div></DashboardShell>;
}

const statusLabels = { ASSIGNED: 'Draf', LIVE: 'Tayang', EXPIRED: 'Kedaluwarsa' } as const;

export function InvitationStatus({ status }: { status: keyof typeof statusLabels }) {
  return <span className={`mumix-status mumix-status--${status.toLowerCase()}`}>{statusLabels[status]}</span>;
}
