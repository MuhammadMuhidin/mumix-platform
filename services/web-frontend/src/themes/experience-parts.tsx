import type { ReactNode } from 'react';
import type { InvitationProps } from './invitation';
import { Countdown } from './invitation-opening';

type Props = Pick<InvitationProps, 'content' | 'slug' | 'demoMedia' | 'labels'>;
const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' });
const dateLabel = (value: string) => date.format(new Date(value + 'T12:00:00+07:00'));
const mediaUrl = (props: Props, id: string) => props.demoMedia?.[id] ?? `/api/media/${props.slug}/${id}`;
export function Cover({ content, guestName, labels, children }: Pick<InvitationProps, 'content' | 'guestName' | 'labels'> & { children?: ReactNode }) {
  return <><p className="eyebrow">{labels.coverEyebrow}</p>{children}<h1>{content.bride} <span>&amp;</span> {content.groom}</h1>
    <p>{labels.coverRecipient}</p><p className="recipient">{guestName}</p></>;
}
export function Welcome({ content, labels }: Props) {
  return <><p className="eyebrow">{labels.welcomeEyebrow}</p><h2>{labels.welcomeHeading}</h2>
    <p className="invitation-message">{content.welcome || labels.welcomeFallback}</p></>;
}
export function Prayer({ content, labels }: Props) {
  return <><p className="eyebrow">{labels.prayerEyebrow}</p><h2>{labels.prayerHeading}</h2>
    <p className="invitation-message">{content.prayer || labels.prayerFallback}</p></>;
}
export function Couple({ content, slug, demoMedia, labels }: Props) {
  const people = [
    { name: content.bride, label: labels.brideLabel, order: content.family.brideChildOrder, father: content.family.brideFather, mother: content.family.brideMother, photo: content.bridePhoto },
    { name: content.groom, label: labels.groomLabel, order: content.family.groomChildOrder, father: content.family.groomFather, mother: content.family.groomMother, photo: content.groomPhoto },
  ];
  return <div className="experience-couple">{people.map(person => <article key={person.label}>
    {person.photo && content.media.some(media => media.id === person.photo && media.kind === 'PHOTO') &&
      // eslint-disable-next-line @next/next/no-img-element
      <img src={demoMedia?.[person.photo] ?? `/api/media/${slug}/${person.photo}`} alt={`${labels.photoAlt} ${person.name}`} loading="lazy" />}
    <p className="eyebrow">{person.label}</p><h3>{person.name}</h3>
    {(person.father || person.mother) && <p>{person.label}{person.order ? ' ' + person.order : ''} {labels.childOf}
      {person.father && <> {labels.fatherTitle} {person.father.replace(/^(?:bapak|pak)\s+/i, '')}</>}
      {person.mother && <> &amp; {labels.motherTitle} {person.mother.replace(/^ibu\s+/i, '')}</>}</p>}
  </article>)}</div>;
}
export function Events({ content, labels }: Props) {
  const first = content.events[0];
  return <><p className="eyebrow">{labels.eventsEyebrow}</p><h2>{labels.eventsHeading}</h2>
    {first?.date && first.time && <Countdown startsAt={`${first.date}T${first.time}:00+07:00`} labels={labels} />}
    <div className="experience-events">{content.events.map((event, index) => <article key={index}>
      <p className="eyebrow">{`0${index + 1}`}</p><h3>{event.title}</h3>
      <p>{event.date ? dateLabel(event.date) : ''}{event.time ? ` · ${event.time} ${labels.timezone}` : ''}</p>
      <strong>{event.venue}</strong><p>{event.address}</p>
    </article>)}</div></>;
}
export function Gallery(props: Props) {
  return <><p className="eyebrow">{props.labels.galleryEyebrow}</p><h2>{props.labels.galleryHeading}</h2><div className="experience-gallery">
    {props.content.media.map(({ id, kind }, index) => kind === 'PHOTO' ?
      // eslint-disable-next-line @next/next/no-img-element
      <figure key={id}><img src={mediaUrl(props, id)} alt={`${props.labels.galleryItem} ${index + 1}`} loading="lazy" /><figcaption>{props.labels.galleryItem} {String(index + 1).padStart(2, '0')}</figcaption></figure>
      : <figure key={id}><video src={mediaUrl(props, id)} controls preload="metadata" aria-label={`${props.labels.videoAlt} ${index + 1}`} /></figure>)}
  </div></>;
}
export function Story({ content, labels }: Props) {
  return <><p className="eyebrow">{labels.storyEyebrow}</p><h2>{labels.storyHeading}</h2><div className="experience-story">
    {content.story.split(/\n\s*\n/).filter(Boolean).map((part, index) => <article key={index}>
      <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><p className="invitation-message">{part}</p>
    </article>)}</div></>;
}
export function Gift({ content, labels }: Props) {
  if (!content.gift.account) return null;
  return <><p className="eyebrow">{labels.giftEyebrow}</p><h2>{labels.giftHeading}</h2>
    <p>{content.gift.bank} · {content.gift.account}</p><p>{content.gift.holder}</p></>;
}
export function Thanks({ content, labels }: Props) {
  return <><p className="eyebrow">{labels.thanksEyebrow}</p><h2>{labels.thanksHeading}</h2>
    <p>{labels.thanksMessage}</p><p>{labels.thanksCouple}</p>
    <strong>{content.bride} &amp; {content.groom}</strong></>;
}
export function ChapterNav({ items, ariaLabel }: { items: { href: string; label: string }[]; ariaLabel: string }) {
  return <nav className="experience-nav" aria-label={ariaLabel}>
    {items.map(item => <a href={item.href} key={item.href}>{item.label}</a>)}
  </nav>;
}
