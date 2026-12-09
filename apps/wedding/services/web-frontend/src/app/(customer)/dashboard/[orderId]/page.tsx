import { z } from 'zod';
import { invitationPeriodEnd, formatInvitationDate } from '@/lib/invitation-period';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InvitationEditor } from '@/components/invitation-editor';
import { ShareInvitation } from '@/components/share-invitation';
import { InvitationSaveToast } from '@/components/invitation-save-toast';
import { DashboardLayout, InvitationStatus } from '@/components/dashboard-layout';
import { ArchivedOrderHistory } from '@/components/archived-order-history';
import { call } from '@/lib/backend';
import { catalogTrack } from '@/lib/music';
import { id } from '@/lib/contracts';
import { listOrders, loadAssets, loadInvitation, loadResponseCounts, loadResponses } from '@/lib/customer';
import { connection } from 'next/server';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';
import { loadThemeCatalog, loadThemePresentation } from '@/lib/theme-presentation';
import { draftContent } from '@/themes/contract';
import { saveInvitation } from './actions';

export default async function CustomerInvitation({ params, searchParams }: PageProps<'/dashboard/[orderId]'>) {
  await connection();
  const session = await requireSession('CUSTOMER');
  return renderCustomerPage(params, searchParams, session, new Date().getTime());
}

async function renderCustomerPage(params: PageProps<'/dashboard/[orderId]'>['params'], searchParams: PageProps<'/dashboard/[orderId]'>['searchParams'], session: Awaited<ReturnType<typeof requireSession>>, now: number) {
  const [{ orderId }, query] = await Promise.all([params, searchParams]);
  if (!id.safeParse(orderId).success) notFound();

  const [orders, themes] = await Promise.all([listOrders(session), loadThemeCatalog()]);
  const order = orders.find(({ id }) => id === orderId);
  if (!order) notFound();
  const invitation = await loadInvitation(orderId, session);
  const status = invitation && invitation.status !== 'ASSIGNED' ? invitation.status : order.status;
  const archived = status === 'EXPIRED';
  const tab = query.tab === 'ucapan' ? 'ucapan' : 'rsvp';
  const readPage = (value: unknown) =>
    typeof value === 'string' && /^(?:[0-4]?\d{1,4})$/.test(value) ? Number(value) : 0;
  const rsvpPage = readPage(query.halamanRsvp);
  const wishPage = readPage(query.halamanUcapan);
  const pageSize = 20;
  const counts = archived && invitation ? await loadResponseCounts(orderId, session) : null;
  const total = counts ? (tab === 'rsvp' ? counts.rsvps : counts.wishes) : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const historyPage = Math.min(tab === 'rsvp' ? rsvpPage : wishPage, totalPages - 1);
  const page = archived ? historyPage : readPage(query.halaman);
  const [assets, tracks, responsePage] = await Promise.all([
    status === 'ASSIGNED' ? loadAssets(order, session) : [],
    status === 'ASSIGNED' ? call('invitation', '/music/catalog', z.array(catalogTrack), session) : [],
    invitation && (!archived || total > 0) ? loadResponses(orderId, page * pageSize, pageSize, session) : null,
  ]);
  const groom = invitation?.content.groom;
  const bride = invitation?.content.bride;
  // Match the public invitation's bride-then-groom ordering.
  const couple = [bride, groom].filter((name): name is string => typeof name === 'string' && !!name.trim())
    .map((name) => name.trim()).join(' & ') || 'Belum tercatat';
  const theme = getTheme(order.themeId);
  const activeThemeName = themes.find(item => item.id === order.themeId)?.name;
  const themeName = activeThemeName ?? (await loadThemePresentation(order.themeId)).theme.name;
  const content = draftContent.safeParse(invitation?.content);
  const saveMessage = query.tersimpan === 'live' && status === 'LIVE' ? 'Undangan sudah LIVE.' : undefined;

  return (
    <DashboardLayout area="customer" current={archived ? '/dashboard?panel=riwayat' : '/dashboard'}>
      <header className="mumix-detail-header" data-reveal>
        <div className="actions mumix-detail-actions">
          <Link className="button mumix-detail-back" href={status === 'EXPIRED' ? '/dashboard?panel=riwayat' : '/dashboard'}>
            <span aria-hidden="true">← </span>Kembali ke pesanan
          </Link>
          {status === 'LIVE' && invitation && <a className="button" href={`/${invitation.slug}`}>
            Buka Undangan <span aria-hidden="true">↗</span>
          </a>}
        </div>
        <div className="section-heading"><h1>{themeName}</h1><InvitationStatus status={status} /></div>
      </header>
      {saveMessage && <InvitationSaveToast key={`${invitation?.version}-${query.tersimpan}`} message={saveMessage} />}
      {archived ? (
        <ArchivedOrderHistory
          orderId={orderId}
          themeName={themeName}
          couple={couple}
          publishedAt={invitation?.publishedAt ?? null}
          expiredAt={invitation?.expiredAt ?? null}
          counts={counts ?? { rsvps: 0, wishes: 0 }}
          responses={responsePage}
          tab={tab}
          rsvpPage={rsvpPage}
          wishPage={wishPage}
          page={historyPage}
          totalPages={totalPages}
        />
      ) : (
        <>
          {status === 'ASSIGNED' ? <div className="workspace-grid" data-reveal>
            <section className="panel mumix-order-editor-panel" id="detail-undangan" style={{ gridColumn: '1 / -1' }}>
              <h2>Detail Undangan</h2>
              {theme ? <InvitationEditor action={saveInvitation.bind(null, orderId)} key={orderId}
                initialSlug={invitation?.slug ?? ''} current={content.data}
                  version={invitation?.version ?? 0} orderId={orderId} orderVersion={order.version}
                  assets={assets} tracks={tracks} musicId={invitation?.musicId ?? ''} /> : <p>Tema pesanan ini sudah tidak tersedia.</p>}
            </section>
          </div> : (
            <section className="panel" data-reveal>
              <h2>Undangan telah diterbitkan</h2>
              {invitation?.publishedAt && <dl className="mumix-order-dates"><dt>Mulai tayang</dt><dd>{formatInvitationDate(invitation.publishedAt)}</dd><dt>Berakhir</dt><dd>{formatInvitationDate(invitationPeriodEnd(invitation.publishedAt))}</dd><dt>Sisa masa aktif</dt><dd>{Math.max(0, Math.ceil((Date.parse(invitationPeriodEnd(invitation.publishedAt))-now)/86400000))} hari</dd></dl>}
              <p>Konten, media, musik, dan alamat undangan tidak dapat diubah kembali.</p>
              <p>{couple}</p>
              {invitation && <label>Alamat undangan (slug)<input value={invitation.slug} readOnly aria-describedby="published-slug-hint" /></label>}
              {invitation && <p id="published-slug-hint" className="mumix-editor-hint">Alamat terkunci sejak publikasi.</p>}
              {status === 'LIVE' && invitation && <ShareInvitation slug={invitation.slug} couple={couple} />}
            </section>
          )}
        <section className="workspace-grid" data-reveal>
          <article className="panel" id="ucapan-tamu">
            <h2>Ucapan Tamu</h2>
            {responsePage?.wishes.length ? (
              <ul className="records records--wishes" role="list" aria-label="Ucapan tamu" tabIndex={0}>{responsePage.wishes.map(({ id, name, message }) =>
                <li key={id}><strong>{name}</strong><p>{message}</p></li>)}</ul>
            ) : <p>Belum ada ucapan di halaman ini.</p>}
          </article>
          <article className="panel" id="rsvp-tamu">
            <h2>RSVP Tamu</h2>
            {responsePage?.rsvps.length ? (
              <ul className="records">{responsePage.rsvps.map(({ id, name, attendance, guestCount }) =>
                <li key={id}><strong>{name}</strong><p>{attendance === 'HADIR' ? `Hadir · ${guestCount} tamu` : 'Tidak hadir'}</p></li>)}</ul>
            ) : <p>Belum ada RSVP di halaman ini.</p>}
          </article>
        </section>
        <div className="actions">
          {page > 0 && <Link href={`?halaman=${page - 1}`}>Sebelumnya</Link>}
          {responsePage && Math.max(responsePage.wishes.length, responsePage.rsvps.length) === pageSize
            && <Link href={`?halaman=${page + 1}`}>Berikutnya</Link>}
        </div>
        </>
      )}
    </DashboardLayout>
  );
}
