import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { BackendError, call } from '@/lib/backend';
import { guestbook, slugSyntax } from '@/lib/contracts';
import { personalize, readPublicInvitation } from '@/lib/public-invitation';
import { getTheme } from '@/themes';
import { sendRsvp, sendWish } from './actions';

const wishDate = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric',
});
const wishTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function GuestFields({ name }: { name: string }) {
  return (
    <>
      <label>Nama tamu<input name="name" defaultValue={name === 'Tamu Undangan' ? '' : name} required maxLength={60} /></label>
      <div hidden><label>Situs web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    </>
  );
}

export default async function LiveInvitation({ params, searchParams }: PageProps<'/[slug]'>) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  if (!slugSyntax.safeParse(slug).success) notFound();

  const pageSize = 20;
  const offset = typeof query.halaman === 'string' && /^(?:[0-4]?\d{1,4})$/.test(query.halaman)
    ? Number(query.halaman) * pageSize : 0;
  const guestName = personalize(query.to);
  const result = await Promise.all([
    readPublicInvitation(slug),
    call('invitation', `/${slug}/wishes?offset=${offset}&limit=${pageSize}`, guestbook),
  ]).catch((error: unknown) => {
    if (error instanceof BackendError && error.status === 404) notFound();
    if (error instanceof BackendError && error.status === 410) return null;
    throw error;
  });
  if (!result) return <main className="shell"><h1>Undangan Kedaluwarsa</h1></main>;
  const [invitation, { wishes }] = result;
  const theme = getTheme(invitation.themeId);
  const content = theme?.schema.safeParse(invitation.content);
  if (!theme || !content?.success) throw new Error('Undangan tidak dapat dirender.');
  const pageHref = (page: number) => `?${new URLSearchParams({ to: guestName, halaman: String(page) })}#ucapan`;
  return theme.render({
    content: content.data, slug, guestName, initiallyOpen: typeof query.halaman === 'string',
    children: (
      <>
        <div className="grid">
          <section className="panel">
            <h2>Tulis Ucapan</h2>
            <ActionForm action={sendWish.bind(null, slug)} label="Kirim Ucapan">
              <GuestFields name={guestName} />
              <label>Ucapan<textarea name="message" required maxLength={500} /></label>
            </ActionForm>
          </section>
          <section className="panel">
            <h2>Konfirmasi Kehadiran</h2>
            <ActionForm action={sendRsvp.bind(null, slug)} label="Kirim RSVP">
              <GuestFields name={guestName} />
              <label>Kehadiran<select name="attendance"><option value="HADIR">Hadir</option><option value="TIDAK_HADIR">Tidak Hadir</option></select></label>
              <label>Jumlah tamu jika hadir<input name="guestCount" type="number" min={1} max={10} defaultValue={1} /></label>
            </ActionForm>
          </section>
        </div>
        <h2 id="ucapan">Ucapan Tamu</h2>
        {wishes.length === 0 ? <p>Belum ada ucapan di halaman ini.</p> : (
          <ul className="records records--wishes" role="list" aria-label="Ucapan tamu" tabIndex={0}>
            {wishes.map(({ id, name, message, createdAt }) => {
              const sentAt = new Date(createdAt);
              return (
                <li key={id}>
                  <div className="wish-byline">
                    <strong>{name}</strong>{' '}
                    <span className="wish-byline-time">{'-\u00a0'}<time dateTime={createdAt}>{wishDate.format(sentAt)} · {wishTime.format(sentAt)} WIB</time></span>
                  </div>
                  <p>{message}</p>
                </li>
              );
            })}
          </ul>
        )}
        <div className="actions">
          {offset > 0 && <a href={pageHref(offset / pageSize - 1)}>Sebelumnya</a>}
          {wishes.length === pageSize && <a href={pageHref(offset / pageSize + 1)}>Berikutnya</a>}
        </div>
      </>
    ),
  });
}
