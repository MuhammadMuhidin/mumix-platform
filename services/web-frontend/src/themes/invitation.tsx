import type { ReactNode } from 'react';
import type { CatalogTheme } from './catalog';
import type { ThemeContent } from './contract';

export interface InvitationProps {
  content: ThemeContent;
  slug: string;
  guestName: string;
  children: ReactNode;
}

const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' });

export function Invitation({ content, slug, guestName, children, variant }: InvitationProps & {
  variant: CatalogTheme['id'];
}) {
  return (
    <main className={`invitation ${variant}`}>
      <header className="invitation-hero">
        <div className="invitation-hero-copy">
          <p className="eyebrow">Undangan Pernikahan</p>
          <h1>{content.bride} <span>&amp;</span> {content.groom}</h1>
          <p className="invitation-family">Putri {content.family.brideChildOrder || '—'} dari {content.family.brideFather || '—'} &amp; {content.family.brideMother || '—'}<br />
            Putra {content.family.groomChildOrder || '—'} dari {content.family.groomFather || '—'} &amp; {content.family.groomMother || '—'}</p>
          <p>Kepada Yth.</p>
          <p className="recipient">{guestName}</p>
          <a className="button" href="#acara">Lihat Acara</a>
        </div>
      </header>
      <section className="invitation-section" id="acara">
        <h2>Acara Pernikahan</h2>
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
      {content.story && <section className="invitation-section"><h2>Kisah Kami</h2><p className="prose">{content.story}</p></section>}
      {content.media.length > 0 && (
        <section className="invitation-section">
          <h2>Galeri</h2>
          <div className="grid">
            {content.media.map(({ id, kind }, index) => {
              const url = `/api/media/${slug}/${id}`;
              return kind === 'PHOTO'
                // Same-origin BFF delivery maintains the invitation's access rules.
                // eslint-disable-next-line @next/next/no-img-element
                ? <img key={id} src={url} alt={`Foto galeri ${index + 1}`} loading="lazy" />
                : <video key={id} src={url} controls preload="metadata" aria-label="Video pernikahan" />;
            })}
          </div>
        </section>
      )}
      {content.gift.account && (
        <section className="invitation-section">
          <h2>Hadiah Pernikahan</h2>
          <p>{content.gift.bank} · {content.gift.account}</p>
          <p>{content.gift.holder}</p>
        </section>
      )}
      <section className="invitation-section">{children}</section>
    </main>
  );
}
