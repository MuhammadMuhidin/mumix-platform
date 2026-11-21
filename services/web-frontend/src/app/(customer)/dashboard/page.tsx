import Link from 'next/link';
import { DashboardLayout, InvitationStatus } from '@/components/dashboard-layout';
import { ThemePreview } from '@/components/theme-preview';
import { listOrders } from '@/lib/customer';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';

export default async function Dashboard({ searchParams }: PageProps<'/dashboard'>) {
  const session = await requireSession('CUSTOMER');
  const orders = await listOrders(session);
  const history = (await searchParams).panel === 'riwayat';
  const active = orders.filter(({ status }) => status !== 'EXPIRED');
  const archived = orders.filter(({ status }) => status === 'EXPIRED');
  const visibleOrders = history ? archived : active;

  return (
    <DashboardLayout area="customer" current={history ? '/dashboard?panel=riwayat' : '/dashboard'}>
      <header className="mumix-dashboard-heading">
        <h1>{history ? 'Riwayat Pesanan' : 'Pesanan Saya'}</h1>

        <p className="identifier">{session.user.email}</p>
      </header>
      <dl className="mumix-admin-stats">
        <div><dt>Pesanan berjalan</dt><dd>{active.length}</dd></div>
        <div><dt>Riwayat pesanan</dt><dd>{archived.length}</dd></div>
      </dl>
      <div className="mumix-order-list">
        {visibleOrders.length === 0 ? (
          <section className="panel">
            <h2>{history ? 'Belum ada riwayat pesanan' : 'Belum ada pesanan berjalan'}</h2>
            {!history && <Link className="button" href="/collections">Lihat koleksi undangan</Link>}
          </section>
        ) : (
          <ul className="mumix-orders">
            {visibleOrders.map(({ id, themeId, status }) => {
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
      </div>
    </DashboardLayout>
  );
}
