import Link from 'next/link';
import { DashboardLayout, InvitationStatus } from '@/components/dashboard-layout';
import { ThemePreview } from '@/components/theme-preview';
import { listOrders, loadInvitation, loadResponseCounts } from '@/lib/customer';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';

const historyDate = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric',
});
const historyTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function HistoryTimestamp({ value }: { value?: string | null }) {
  if (!value) return 'Tidak tercatat';
  const timestamp = new Date(value);
  return <time dateTime={value}>{historyDate.format(timestamp)} · {historyTime.format(timestamp)} WIB</time>;
}

export default async function Dashboard({ searchParams }: PageProps<'/dashboard'>) {
  const session = await requireSession('CUSTOMER');
  const orders = await listOrders(session);
  const history = (await searchParams).panel === 'riwayat';
  const active = orders.filter(({ status }) => status !== 'EXPIRED');
  const archived = orders.filter(({ status }) => status === 'EXPIRED');
  const visibleOrders = history ? archived : active;
  const orderCards = await Promise.all(visibleOrders.map(async (order) => {
    const [invitation, counts] = await Promise.all([
      loadInvitation(order.id, session),
      history ? null : loadResponseCounts(order.id, session),
    ]);
    const groom = invitation?.content.groom;
    const bride = invitation?.content.bride;
    const groomName = (typeof groom === 'string' && groom.trim()) || 'Adam';
    const brideName = (typeof bride === 'string' && bride.trim()) || 'Hawa';
    return { ...order, counts, publishedAt: invitation?.publishedAt, expiredAt: invitation?.expiredAt, couple: `${groomName} & ${brideName}` };
  }));

  return (
    <DashboardLayout area="customer" current={history ? '/dashboard?panel=riwayat' : '/dashboard'}>
      <header className="mumix-dashboard-heading" data-reveal>
        <h1>{history ? 'Riwayat Pesanan' : 'Pesanan Saya'}</h1>

        <p className="identifier">{session.user.email}</p>
      </header>
      <dl className="mumix-admin-stats" data-reveal>
        <div><dt>Pesanan berjalan</dt><dd>{active.length}</dd></div>
        <div><dt>Riwayat pesanan</dt><dd>{archived.length}</dd></div>
      </dl>
      <div className="mumix-order-list" data-reveal>
        {visibleOrders.length === 0 ? (
          <section className="panel">
            <h2>{history ? 'Belum ada riwayat pesanan' : 'Belum ada pesanan berjalan'}</h2>
            {!history && <Link className="button" href="/collections">Lihat koleksi undangan</Link>}
          </section>
        ) : (
          <ul className="mumix-orders">
            {orderCards.map(({ id, themeId, status, counts, couple, publishedAt, expiredAt }) => {
              const href = `/dashboard/${id}`;
              return (
                <li key={id} className="mumix-order">
                  <ThemePreview id={themeId} couple={couple} />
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
                    {counts && (
                      <div className="actions mumix-order-links">
                        <span>RSVP tamu ({counts.rsvps})</span>
                        <span>Ucapan tamu ({counts.wishes})</span>
                      </div>
                    )}
                    {history && (
                      <dl className="mumix-order-dates">
                        <dt>Mulai tayang</dt>
                        <dd><HistoryTimestamp value={publishedAt} /></dd>
                        <dt>Kedaluwarsa</dt>
                        <dd><HistoryTimestamp value={expiredAt} /></dd>
                      </dl>
                    )}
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
