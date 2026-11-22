import { InvitationOpening } from '../invitation-opening';
import type { InvitationProps } from '../invitation';
import { sectionPresence } from '../section-presence';
import { Cover, Welcome, Prayer, Couple, Events, Gallery, Story, Gift, Thanks } from '../experience-parts';
import { ChapterNav } from '../chapter-nav';
import styles from './style.module.css';
import { motionRules } from './motion';
import './legacy.css';
import './decorations.css';
import './motion.css';
import './micro-interactions.css';
import './ambient-scene.css';
import './story.css';
import { NocturneAtmosphere } from './ambient-scene';
import { ThemeMotion } from '../theme-motion';

/** Isolated art direction and composition for nocturne; business state remains shared. */
export function Nocturne(props: InvitationProps) {
  const { content, guestName, initiallyOpen, children } = props;
  const { gallery: hasGallery, story: hasStory, welcome: hasWelcome, prayer: hasPrayer, gift: hasGift } = sectionPresence(content);
  return <main className={'invitation nocturne ' + styles.theme}>
    <ThemeMotion rules={motionRules}><InvitationOpening initiallyOpen={initiallyOpen} labels={props.labels} ambience={<NocturneAtmosphere />} navigation={<ChapterNav ariaLabel={props.labels.navAria} items={[...(hasWelcome ? [{ href: '#salam', label: props.labels.navWelcome }] : []),
        { href: '#mempelai', label: props.labels.navCouple },
        { href: '#acara', label: props.labels.navEvents },
        ...(hasGallery ? [{ href: '#galeri', label: props.labels.navGallery }] : []),
        ...(hasStory ? [{ href: '#kisah', label: props.labels.navStory }] : []),
        ...(hasPrayer ? [{ href: '#doa', label: props.labels.prayerHeading }] : []),
        { href: '#ucapan', label: props.labels.navResponses },
        ...(hasGift ? [{ href: '#hadiah', label: props.labels.giftHeading }] : [])]} />} cover={<>
      <div className="theme-microfield" aria-hidden="true">
        {Array.from({ length: 18 }, (_, index) => <i key={index} />)}
      </div>
      <div className="monogram" aria-hidden="true">✦</div>
      <Cover content={content} guestName={guestName} labels={props.labels} />
    </>}>
      {hasWelcome && <section className="invitation-section experience-welcome" id="salam"><NocturneAtmosphere chapter="salam" /><Welcome {...props}/></section>}
      <section className="invitation-section experience-people" id="mempelai"><NocturneAtmosphere chapter="mempelai" /><Couple {...props}/></section><section className="invitation-section experience-ceremony" id="acara"><NocturneAtmosphere chapter="acara" /><Events {...props}/></section>{hasGallery && <section className="invitation-section experience-memories" id="galeri"><NocturneAtmosphere chapter="galeri" /><Gallery {...props}/></section>}{hasStory && <section className="invitation-section experience-tale" id="kisah"><NocturneAtmosphere chapter="kisah" /><Story {...props}/></section>}{hasPrayer && <section className="invitation-section experience-prayer" id="doa"><NocturneAtmosphere chapter="doa" /><Prayer {...props}/></section>}
      <section className="invitation-section experience-guestbook" id="ucapan"><NocturneAtmosphere chapter="ucapan" /><h2>{props.labels.responseHeading}</h2>{children}</section>
      {hasGift && <section className="invitation-section experience-gift" id="hadiah"><NocturneAtmosphere chapter="hadiah" /><Gift {...props}/></section>}
      <footer className="invitation-section experience-footer"><NocturneAtmosphere chapter="penutup" /><Thanks {...props}/></footer>
    </InvitationOpening></ThemeMotion>
  </main>;
}
