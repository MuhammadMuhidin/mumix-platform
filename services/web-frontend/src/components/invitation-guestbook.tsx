import { ActionForm, type FormAction } from '@/components/action-form';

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

export function InvitationGuestbook({ guestName, wishes, wishAction, rsvpAction, previousHref, nextHref }: {
  guestName: string;
  wishes: { id: string; name: string; message: string; createdAt: string }[];
  wishAction: FormAction;
  rsvpAction: FormAction;
  previousHref?: string;
  nextHref?: string;
}) {
  return (
    <>
      <div className="grid">
        <section className="panel">
          <h2>Tulis Ucapan</h2>
          <ActionForm action={wishAction} label="Kirim Ucapan">
            <GuestFields name={guestName} />
            <label>Ucapan<textarea name="message" required maxLength={500} /></label>
          </ActionForm>
        </section>
        <section className="panel">
          <h2>Konfirmasi Kehadiran</h2>
          <ActionForm action={rsvpAction} label="Kirim RSVP">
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
        {previousHref && <a href={previousHref}>Sebelumnya</a>}
        {nextHref && <a href={nextHref}>Berikutnya</a>}
      </div>
    </>
  );
}
