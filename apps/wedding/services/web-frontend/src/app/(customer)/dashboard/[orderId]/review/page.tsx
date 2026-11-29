import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { InvitationGuestbook } from '@/components/invitation-guestbook';
import { id } from '@/lib/contracts';
import { listOrders, loadAssets, loadInvitation } from '@/lib/customer';
import { requireSession } from '@/lib/session';
import { loadThemePresentation } from '@/lib/theme-presentation';
import { getTheme, renderTheme } from '@/themes';
import { DEMO_COVER_MEDIA_ID } from '@/themes/demo-photo-ids';
import { publishInvitation } from '../actions';
import styles from './review-controls.module.css';

async function previewResponse() {
  'use server';
  return { success: 'Mode review. Respons tamu tidak disimpan.' };
}

export default async function ReviewInvitation({ params }: { params: Promise<{ orderId: string }> }) {
  const session = await requireSession('CUSTOMER');
  const { orderId } = await params;
  if (!id.safeParse(orderId).success) notFound();
  const order = (await listOrders(session)).find(item => item.id === orderId);
  if (!order) notFound();
  const current = await loadInvitation(orderId, session);
  const editor = `/dashboard/${orderId}`;
  if (!current || order.status !== 'ASSIGNED' || current.status !== 'ASSIGNED') redirect(editor);
  const theme = getTheme(order.themeId);
  const content = theme?.schema.safeParse(current.content);
  if (!content?.success) redirect(editor);
  const [assets, { labels }] = await Promise.all([loadAssets(order, session), loadThemePresentation(order.themeId)]);
  const ready = assets.every(item => item.variants && !item.replacing)
    && content.data.media.length === assets.length
    && content.data.media.every(item => assets.some(asset => asset.id === item.id && asset.kind === item.kind));
  const revisions = assets.flatMap(item => item.variants ? ['webp' in item.variants ? item.variants.webp : item.variants.video] : []);
  const media = Object.fromEntries(assets.map(item => [item.id, `/api/orders/${orderId}/media/preview/${item.id}`]));
  const cover = content.data.media.find(item => item.kind === 'PHOTO' && item.id === content.data.coverPhoto)
    ?? content.data.media.find(item => item.kind === 'PHOTO' && item.id !== content.data.bridePhoto && item.id !== content.data.groomPhoto);
  if (cover) media[DEMO_COVER_MEDIA_ID] = media[cover.id];
  return <>
    {await renderTheme(order.themeId, {
      content: content.data, labels, slug: '', guestName: labels.guestDefaultName, demoMedia: media,
      children: <InvitationGuestbook guestName={labels.guestDefaultName} labels={labels} wishes={[]}
        wishAction={previewResponse} rsvpAction={previewResponse} />,
    })}
    <aside className={styles.controls} aria-label="Tindakan review">
      <details open>
        <summary>Tindakan</summary>
        <div className={styles.actions}>
          <Link className="button quiet" href={editor}>Kembali Edit</Link>
          {ready ? <ActionForm action={publishInvitation.bind(null, orderId, current.version, revisions)}
            label="Publikasikan" confirmation="Pastikan seluruh data sudah benar. Setelah diterbitkan, konten, foto, video, dan alamat undangan tidak dapat diubah kembali. Masa aktif satu bulan dimulai sejak publikasi." />
            : <p role="status">Media berubah atau masih diproses. Kembali ke editor dan review ulang.</p>}
        </div>
      </details>
    </aside>
  </>;
}
