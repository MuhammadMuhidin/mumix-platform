import Link from 'next/link';
import { DashboardLayout, InvitationStatus } from '@/components/dashboard-layout';
import { ThemePreview } from '@/components/theme-preview';
import { listOrders } from '@/lib/customer';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';

export default async function Dashboard() {
  const session = await requireSession('CUSTOMER');
  const orders = await listOrders(session);

  return (
    <DashboardLayout area="customer">
      <header className="mumix-dashboard-heading">
        <h1>Pesanan Saya</h1>
        <p>Kelola undangan pernikahanmu.</p>
        <p className="identifier">{session.user.email}</p>
      </header>
      {orders.length === 0 ? (
        <section className="panel">
          <h2>Belum ada pesanan</h2>
          <Link className="button" href="/collections">Lihat koleksi undangan</Link>
        </section>
      ) : (
        <ul className="mumix-orders">
          {orders.map(({ id, themeId, status }) => {
            const href = `/dashboard/${id}`;
            return (
              <li key={id} className="mumix-order">
                <ThemePreview id={themeId} />
                <div className="mumix-order-body">
                  <div className="mumix-order-header">
                    <div>
                      <h2>{getTheme(themeId)?.name ?? themeId}</h2>
                      <InvitationStatus status={status} />
                    </div>
                    <Link className="button" href={href}>
                      {status === 'EXPIRED' ? 'Lihat Riwayat' : 'Buka Undangan'} <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                  <div className="actions mumix-order-links">
                    {status !== 'EXPIRED' && <Link href={`${href}#detail-undangan`}>Detail undangan</Link>}
                    <Link href={`${href}#rsvp-tamu`}>RSVP tamu</Link>
                    <Link href={`${href}#ucapan-tamu`}>Ucapan tamu</Link>
                  </div>
                  <p className="identifier">ID pesanan {id}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardLayout>
  );
}
