import { InvitationOpening } from '../invitation-opening';
import { resolveCoverImage } from '../cover-image';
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
import './garden-editorial.css';
import './enchanted-garden.css';
import { BotanicalAtmosphere } from './ambient-scene';
import { ThemeMotion } from '../theme-motion';

/** Isolated art direction and composition for botanical; business state remains shared. */
export function Botanical(props: InvitationProps) {
  const { content, guestName, initiallyOpen, children } = props;
  const { gallery: hasGallery, story: hasStory, welcome: hasWelcome, prayer: hasPrayer, gift: hasGift } = sectionPresence(content);
  const hasIntro = hasWelcome || hasPrayer;
  return <main className={'invitation botanical ' + styles.theme}>
    <ThemeMotion rules={motionRules}><InvitationOpening coverImage={resolveCoverImage(props)} initiallyOpen={initiallyOpen} labels={props.labels} ambience={<BotanicalAtmosphere />} navigation={<ChapterNav ariaLabel={props.labels.navAria} items={[...(hasIntro ? [{ href: '#salam', label: hasWelcome ? props.labels.navWelcome : props.labels.prayerHeading }] : []),
        { href: '#mempelai', label: props.labels.navCouple },
        { href: '#acara', label: props.labels.navEvents },
        ...(hasGallery ? [{ href: '#galeri', label: props.labels.navGallery }] : []),
        ...(hasStory ? [{ href: '#kisah', label: props.labels.navStory }] : []),
        { href: '#ucapan', label: props.labels.navResponses },
        ...(hasGift ? [{ href: '#hadiah', label: props.labels.giftHeading }] : [])]} />} cover={<>
      <div className="theme-microfield" aria-hidden="true">
        {Array.from({ length: 18 }, (_, index) => <i key={index} />)}
      </div>
      <Cover content={content} guestName={guestName} labels={props.labels} />
    </>}>
      {hasIntro && <section className="invitation-section experience-welcome" id="salam"><BotanicalAtmosphere chapter="salam" /><Welcome {...props}/><Prayer {...props}/></section>}
      <section className="invitation-section experience-people" id="mempelai"><BotanicalAtmosphere chapter="mempelai" /><h2>{props.labels.navCouple}</h2><Couple {...props}/></section><section className="invitation-section experience-ceremony" id="acara"><BotanicalAtmosphere chapter="acara" /><Events {...props}/></section>{hasGallery && <section className="invitation-section experience-memories" id="galeri"><BotanicalAtmosphere chapter="galeri" /><Gallery {...props}/></section>}{hasStory && <section className="invitation-section experience-tale" id="kisah"><BotanicalAtmosphere chapter="kisah" /><Story {...props}/></section>}
      <section className="invitation-section experience-guestbook" id="ucapan"><BotanicalAtmosphere chapter="ucapan" /><h2>{props.labels.responseHeading}</h2>{children}</section>
      {hasGift && <section className="invitation-section experience-gift" id="hadiah"><BotanicalAtmosphere chapter="hadiah" /><Gift {...props}/></section>}
      <footer className="invitation-section experience-footer"><BotanicalAtmosphere chapter="penutup" /><Thanks {...props}/></footer>
    </InvitationOpening></ThemeMotion>
  </main>;
}
