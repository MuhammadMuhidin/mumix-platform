import type { ThemeLabels } from '@/themes/presentation';
import { ActionForm, type FormAction } from '@/components/action-form';

const wishDate = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric',
});
const wishTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function GuestFields({ name, labels }: { name: string; labels: ThemeLabels }) {
  return (
    <>
      <label>{labels.guestNameLabel}<input name="name" defaultValue={name === labels.guestDefaultName ? '' : name} required maxLength={60} /></label>
      <div hidden><label>{labels.guestSiteLabel}<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    </>
  );
}

export function InvitationGuestbook({ guestName, wishes, wishAction, rsvpAction, previousHref, nextHref, labels }: {
  guestName: string;
  labels: ThemeLabels;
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
          <h2>{labels.guestWishHeading}</h2>
          <ActionForm action={wishAction} label={labels.guestWishButton}>
            <GuestFields name={guestName} labels={labels} />
            <label className="guest-wish-field">{labels.guestWishLabel}<textarea className="guest-wish-message" name="message" required maxLength={500} /></label>
          </ActionForm>
        </section>
        <section className="panel">
          <h2>{labels.guestRsvpHeading}</h2>
          <ActionForm action={rsvpAction} label={labels.guestRsvpButton}>
            <GuestFields name={guestName} labels={labels} />
            <label>{labels.guestRsvpAttendanceLabel}<select name="attendance"><option value="HADIR">{labels.guestRsvpYes}</option><option value="TIDAK_HADIR">{labels.guestRsvpNo}</option></select></label>
            <label>{labels.guestCountLabel}<input name="guestCount" type="number" min={1} max={10} defaultValue={1} /></label>
          </ActionForm>
        </section>
      </div>
      <h2 id="daftar-ucapan">{labels.guestWishesHeading}</h2>
      {wishes.length === 0 ? <p>{labels.guestNoWishes}</p> : (
        <ul className="records records--wishes" role="list" aria-label={labels.guestWishesHeading} tabIndex={0}>
          {wishes.map(({ id, name, message, createdAt }) => {
            const sentAt = new Date(createdAt);
            return (
              <li key={id}>
                <div className="wish-byline">
                  <strong>{name}</strong>{' '}
                  <span className="wish-byline-time">{'-\u00a0'}<time dateTime={createdAt}>{wishDate.format(sentAt)} · {wishTime.format(sentAt)} {labels.guestTimeZone}</time></span>
                </div>
                <p>{message}</p>
              </li>
            );
          })}
        </ul>
      )}
      <div className="actions">
        {previousHref && <a href={previousHref}>{labels.guestPrevious}</a>}
        {nextHref && <a href={nextHref}>{labels.guestNext}</a>}
      </div>
    </>
  );
}
