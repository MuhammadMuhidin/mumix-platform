import Link from 'next/link';
import { DashboardLayout, InvitationStatus } from '@/components/dashboard-layout';
import { ThemePreview } from '@/components/theme-preview';
import { invitationPeriodEnd, formatInvitationDate } from '@/lib/invitation-period';
import { HistoryTimestamp } from '@/components/history-timestamp';
import { listOrders, loadInvitation, loadResponseCounts } from '@/lib/customer';
import { connection } from 'next/server';
import { requireSession } from '@/lib/session';
import { loadThemeCatalog, loadThemePresentation } from '@/lib/theme-presentation';

export default async function Dashboard({ searchParams }: PageProps<'/dashboard'>) {
  await connection();
  const session = await requireSession('CUSTOMER');
  return renderCustomerPage(searchParams, session, new Date().getTime());
}

async function renderCustomerPage(searchParams: PageProps<'/dashboard'>['searchParams'], session: Awaited<ReturnType<typeof requireSession>>, now: number) {
  const [orders, themes] = await Promise.all([listOrders(session), loadThemeCatalog()]);
  const themeById = new Map(themes.map(theme => [theme.id, theme]));
  const missingThemeIds = [...new Set(orders.map((item) => item.themeId))].filter((themeId) => !themeById.has(themeId));
  const archivedThemeNames = new Map(await Promise.all(missingThemeIds.map(async (themeId) =>
    [themeId, (await loadThemePresentation(themeId)).theme.name] as const)));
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
    const groomName = (typeof groom === 'string' && groom.trim()) || themeById.get(order.themeId)?.previewGroom || '';
    const brideName = (typeof bride === 'string' && bride.trim()) || themeById.get(order.themeId)?.previewBride || '';
    return { ...order, counts, publishedAt: invitation?.publishedAt, expiredAt: invitation?.expiredAt, couple: `${brideName} & ${groomName}` };
  }));

  return (
    <DashboardLayout area="customer" current={history ? '/dashboard?panel=riwayat' : '/dashboard'}>
      <header className="mumix-dashboard-heading" data-reveal>
        <h1>{history ? 'Riwayat Pesanan' : 'Pesanan Saya'}</h1>

        <p className="identifier">{session.user.email}</p>
        {!history && <><p>Kelola undangan untuk hari istimewamu maupun pasangan yang kamu bantu, dalam satu akun.</p><Link className="button" href="/collections">+ Pesan Undangan Baru</Link></>}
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
                  <ThemePreview id={themeId} couple={couple} caption={themeById.get(themeId)?.previewCaption ?? ''} />
                  <div className="mumix-order-body">
                    <div className="mumix-order-header">
                      <div>
                        <h2>{themeById.get(themeId)?.name ?? archivedThemeNames.get(themeId) ?? themeId}</h2>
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
                    {!history && status === 'LIVE' && publishedAt && <dl className="mumix-order-dates"><dt>Mulai tayang</dt><dd>{formatInvitationDate(publishedAt)}</dd><dt>Berakhir</dt><dd>{formatInvitationDate(invitationPeriodEnd(publishedAt))}</dd><dt>Sisa masa aktif</dt><dd>{Math.max(0, Math.ceil((Date.parse(invitationPeriodEnd(publishedAt))-now)/86400000))} hari</dd></dl>}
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
