import type { ReactNode } from 'react';
import { Countdown, InvitationOpening } from './invitation-opening';
import type { CatalogTheme } from './catalog';
import type { ThemeContent } from './contract';

export interface InvitationProps {
  content: ThemeContent;
  slug: string;
  guestName: string;
  children: ReactNode;
  initiallyOpen?: boolean;
  demoMedia?: Record<string, string>;
}

const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' });

export function Invitation({ content, slug, guestName, children, variant, initiallyOpen, demoMedia }: InvitationProps & {
  variant: CatalogTheme['id'];
}) {
  const { family, events } = content;
  const firstEvent = events[0];
  const portraits = [
    { name: content.bride, title: 'Putri', order: family.brideChildOrder, father: family.brideFather, mother: family.brideMother, photo: content.bridePhoto },
    { name: content.groom, title: 'Putra', order: family.groomChildOrder, father: family.groomFather, mother: family.groomMother, photo: content.groomPhoto },
  ];
  return (
    <main className={`invitation ${variant}`}>
      <InvitationOpening initiallyOpen={initiallyOpen} cover={(
        <>
          <p className="eyebrow">Undangan Pernikahan</p>
          <h1>{content.bride} <span>&amp;</span> {content.groom}</h1>
          <p>Kepada Yth.</p>
          <p className="recipient">{guestName}</p>
        </>
      )}>
        {firstEvent?.date && (
          <p className="invitation-section invitation-intro">{dateFormat.format(new Date(`${firstEvent.date}T12:00:00+07:00`))}</p>
        )}
        <section className="invitation-section invitation-intro">
          <h2>Doa Pernikahan</h2>
          <p className="invitation-message">{content.prayer || 'Semoga pernikahan kami dilimpahi kasih, kebahagiaan, dan kebaikan dalam setiap langkah bersama.'}</p>
        </section>
        <section className="invitation-section invitation-intro">
          <h2>Selamat Datang</h2>
          <p className="invitation-message">{content.welcome || 'Dengan sukacita, kami mengundang Anda untuk hadir dan merayakan pernikahan kami.'}</p>
          <div className="grid invitation-portraits">
            {portraits.map(({ name, title, order, father, mother, photo }) => (
              <article key={title}>
                {photo && content.media.some(({ id, kind }) => id === photo && kind === 'PHOTO') && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={demoMedia?.[photo] ?? `/api/media/${slug}/${photo}`} alt={`Foto ${name}`} loading="lazy" />
                )}
                <h3>{name}</h3>
                {(father || mother) && <p>
                  {title}{order && ` ke-${order}`}{father && ` dari Bapak ${father.replace(/^(?:bapak|pak)\s+/i, '')}`}
                  {mother && <>{father ? <><br />&amp; </> : ' dari '}Ibu {mother.replace(/^ibu\s+/i, '')}</>}
                </p>}
              </article>
            ))}
          </div>
        </section>
        <section className="invitation-section" id="acara">
          <h2>Acara Pernikahan</h2>
          {firstEvent?.date && firstEvent.time && <Countdown startsAt={`${firstEvent.date}T${firstEvent.time}:00+07:00`} />}
          <div className="grid">
            {content.events.map((event, index) => (
              <article className="panel" key={index}>
                <h3>{event.title}</h3>
                <p>{dateFormat.format(new Date(`${event.date}T12:00:00+07:00`))} · {event.time} WIB</p>
                <strong>{event.venue}</strong>
                <p>{event.address}</p>
              </article>
            ))}
          </div>
        </section>
        {content.media.length > 0 && (
          <section className="invitation-section">
            <h2>Galeri</h2>
            <div className="grid">
              {content.media.map(({ id, kind }, index) => {
                const url = demoMedia?.[id] ?? `/api/media/${slug}/${id}`;
                return kind === 'PHOTO'
                  // Same-origin BFF delivery maintains the invitation's access rules.
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img key={id} src={url} alt={`Foto galeri ${index + 1}`} loading="lazy" />
                  : <video key={id} src={url} controls preload="metadata" aria-label="Video pernikahan" />;
              })}
            </div>
          </section>
        )}
        {content.story && <section className="invitation-section"><h2>Kisah Kami</h2><div className="invitation-timeline">{content.story.split(/\n\s*\n/).map((part, index) => <p className="invitation-message" key={index}>{part}</p>)}</div></section>}
        <section className="invitation-section">{children}</section>
        {content.gift.account && (
          <section className="invitation-section">
            <h2>Hadiah Pernikahan</h2>
            <p>{content.gift.bank} · {content.gift.account}</p>
            <p>{content.gift.holder}</p>
          </section>
        )}
        <footer className="invitation-section invitation-intro">
          <h2>Terima Kasih</h2>
          <p>Terima kasih atas doa dan kehadiran Anda.</p>
          <p>Kami yang berbahagia<br /><strong>{content.bride} &amp; {content.groom}</strong></p>
        </footer>
      </InvitationOpening>
    </main>
  );
}
