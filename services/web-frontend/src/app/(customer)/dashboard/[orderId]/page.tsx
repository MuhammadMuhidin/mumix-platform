import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InvitationEditor } from '@/components/invitation-editor';
import { InvitationSaveToast } from '@/components/invitation-save-toast';
import { MediaUpload } from '@/components/media-upload';
import { DashboardLayout, InvitationStatus } from '@/components/dashboard-layout';
import { id } from '@/lib/contracts';
import { listOrders, loadAssets, loadInvitation, loadResponses } from '@/lib/customer';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';
import { draftContent } from '@/themes/contract';
import { saveInvitation } from './actions';

export default async function CustomerInvitation({ params, searchParams }: PageProps<'/dashboard/[orderId]'>) {
  const session = await requireSession('CUSTOMER');
  const [{ orderId }, query] = await Promise.all([params, searchParams]);
  if (!id.safeParse(orderId).success) notFound();

  const order = (await listOrders(session)).find(({ id }) => id === orderId);
  if (!order) notFound();
  const invitation = await loadInvitation(orderId, session);
  const status = invitation && invitation.status !== 'ASSIGNED' ? invitation.status : order.status;
  const page = typeof query.halaman === 'string' && /^(?:[0-4]?\d{1,4})$/.test(query.halaman) ? Number(query.halaman) : 0;
  const pageSize = 20;
  const [assets, responsePage] = await Promise.all([
    status === 'ASSIGNED' ? loadAssets(order, session) : [],
    invitation ? loadResponses(orderId, page * pageSize, pageSize, session) : null,
  ]);
  const theme = getTheme(order.themeId);
  const content = draftContent.safeParse(invitation?.content);
  const saveMessage = query.tersimpan === '1' ? 'Undangan tersimpan.'
    : query.tersimpan === 'live' && status === 'LIVE' ? 'Undangan sudah LIVE.' : undefined;

  return (
    <DashboardLayout area="customer">
      <header className="mumix-detail-header">
        <div className="actions mumix-detail-actions">
          <Link className="button mumix-detail-back" href={status === 'EXPIRED' ? '/dashboard?panel=riwayat' : '/dashboard'}>
            <span aria-hidden="true">← </span>Kembali ke pesanan
          </Link>
          {status === 'LIVE' && invitation && <a className="button" href={`/${invitation.slug}`}>
            Buka Undangan <span aria-hidden="true">↗</span>
          </a>}
        </div>
        <div className="section-heading"><h1>{theme?.name ?? order.themeId}</h1><InvitationStatus status={status} /></div>
      </header>
      {saveMessage && <InvitationSaveToast key={`${invitation?.version}-${query.tersimpan}`} message={saveMessage} />}
      {status === 'EXPIRED' ? <p>Undangan sudah kedaluwarsa. Riwayat respons masih tersedia.</p> : (
        <div className="workspace-grid">
          <section className="panel" id="detail-undangan">
            <h2>Detail Undangan</h2>
            {theme ? <InvitationEditor action={saveInvitation.bind(null, orderId)} key={invitation?.version ?? 0}
              initialSlug={invitation?.slug ?? ''} current={content.data} locked={status === 'LIVE'}
                version={invitation?.version ?? 0} orderId={orderId} orderVersion={order.version}
                photos={(status === 'ASSIGNED' ? assets : content.data?.media ?? []).filter(({ kind }) => kind === 'PHOTO')} /> : <p>Tema pesanan ini sudah tidak tersedia.</p>}
          </section>
          {status === 'ASSIGNED' && theme && <MediaUpload orderId={order.id} orderVersion={order.version} assets={assets} />}
        </div>
      )}
      <section className="workspace-grid">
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
    </DashboardLayout>
  );
}
