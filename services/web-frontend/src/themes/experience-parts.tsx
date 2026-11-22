import type { ReactNode } from 'react';
import type { InvitationProps } from './invitation';
import { Countdown } from './invitation-opening';

type Props = Pick<InvitationProps, 'content' | 'slug' | 'demoMedia'>;
const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' });
const dateLabel = (value: string) => date.format(new Date(value + 'T12:00:00+07:00'));
const mediaUrl = (props: Props, id: string) => props.demoMedia?.[id] ?? `/api/media/${props.slug}/${id}`;
export function Cover({ content, guestName, children }: Pick<InvitationProps, 'content' | 'guestName'> & { children?: ReactNode }) {
  return <><p className="eyebrow">Undangan Pernikahan</p>{children}<h1>{content.bride} <span>&amp;</span> {content.groom}</h1>
    <p>Kepada Yth.</p><p className="recipient">{guestName}</p></>;
}
export function Welcome({ content }: Props) {
  return <><p className="eyebrow">Dengan penuh cinta</p><h2>Selamat Datang</h2>
    <p className="invitation-message">{content.welcome || 'Dengan sukacita, kami mengundang Anda untuk hadir dan merayakan pernikahan kami.'}</p></>;
}
export function Prayer({ content }: Props) {
  return <><p className="eyebrow">Doa &amp; Harapan</p><h2>Doa Pernikahan</h2>
    <p className="invitation-message">{content.prayer || 'Semoga pernikahan kami dilimpahi kasih, kebahagiaan, dan kebaikan dalam setiap langkah bersama.'}</p></>;
}
export function Couple({ content, slug, demoMedia }: Props) {
  const people = [
    { name: content.bride, label: 'Putri', order: content.family.brideChildOrder, father: content.family.brideFather, mother: content.family.brideMother, photo: content.bridePhoto },
    { name: content.groom, label: 'Putra', order: content.family.groomChildOrder, father: content.family.groomFather, mother: content.family.groomMother, photo: content.groomPhoto },
  ];
  return <div className="experience-couple">{people.map(person => <article key={person.label}>
    {person.photo && content.media.some(media => media.id === person.photo && media.kind === 'PHOTO') &&
      // eslint-disable-next-line @next/next/no-img-element
      <img src={demoMedia?.[person.photo] ?? `/api/media/${slug}/${person.photo}`} alt={`Foto ${person.name}`} loading="lazy" />}
    <p className="eyebrow">{person.label}</p><h3>{person.name}</h3>
    {(person.father || person.mother) && <p>{person.label}{person.order ? ' ' + person.order : ''} dari
      {person.father && <> Bapak {person.father.replace(/^(?:bapak|pak)\s+/i, '')}</>}
      {person.mother && <> &amp; Ibu {person.mother.replace(/^ibu\s+/i, '')}</>}</p>}
  </article>)}</div>;
}
export function Events({ content }: Props) {
  const first = content.events[0];
  return <><p className="eyebrow">Catat Tanggalnya</p><h2>Acara Pernikahan</h2>
    {first?.date && first.time && <Countdown startsAt={`${first.date}T${first.time}:00+07:00`} />}
    <div className="experience-events">{content.events.map((event, index) => <article key={index}>
      <p className="eyebrow">{`0${index + 1}`}</p><h3>{event.title}</h3>
      <p>{event.date ? dateLabel(event.date) : ''}{event.time ? ` · ${event.time} WIB` : ''}</p>
      <strong>{event.venue}</strong><p>{event.address}</p>
    </article>)}</div></>;
}
export function Gallery(props: Props) {
  return <><p className="eyebrow">Kenangan Kami</p><h2>Galeri</h2><div className="experience-gallery">
    {props.content.media.map(({ id, kind }, index) => kind === 'PHOTO' ?
      // eslint-disable-next-line @next/next/no-img-element
      <figure key={id}><img src={mediaUrl(props, id)} alt={`Kenangan pernikahan ${index + 1}`} loading="lazy" /><figcaption>Kenangan {String(index + 1).padStart(2, '0')}</figcaption></figure>
      : <figure key={id}><video src={mediaUrl(props, id)} controls preload="metadata" aria-label={`Video pernikahan ${index + 1}`} /></figure>)}
  </div></>;
}
export function Story({ content }: Props) {
  return <><p className="eyebrow">Kisah Kami</p><h2>Kisah Kami</h2><div className="experience-story">
    {content.story.split(/\n\s*\n/).filter(Boolean).map((part, index) => <article key={index}>
      <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><p className="invitation-message">{part}</p>
    </article>)}</div></>;
}
export function Gift({ content }: Props) {
  if (!content.gift.account) return null;
  return <><p className="eyebrow">Tanda Kasih</p><h2>Hadiah Pernikahan</h2>
    <p>{content.gift.bank} · {content.gift.account}</p><p>{content.gift.holder}</p></>;
}
export function Thanks({ content }: Props) {
  return <><p className="eyebrow">Dengan Tulus</p><h2>Terima Kasih</h2>
    <p>Terima kasih atas doa dan kehadiran Anda.</p><p>Kami yang berbahagia</p>
    <strong>{content.bride} &amp; {content.groom}</strong></>;
}
export function ChapterNav({ items }: { items: { href: string; label: string }[] }) {
  return <nav className="experience-nav" aria-label="Navigasi bagian undangan">
    {items.map(item => <a href={item.href} key={item.href}>{item.label}</a>)}
  </nav>;
}
