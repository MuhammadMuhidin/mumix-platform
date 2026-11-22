import { InvitationOpening } from '../invitation-opening';
import type { InvitationProps } from '../invitation';
import { Cover, Welcome, Prayer, Couple, Events, Gallery, Story, Gift, Thanks } from '../experience-parts';
import { ChapterNav } from '../chapter-nav';
import styles from './style.module.css';
import { motionRules } from './motion';
import './legacy.css';
import './decorations.css';
import './motion.css';
import { ThemeMotion } from '../theme-motion';

/** Isolated art direction and composition for nocturne; business state remains shared. */
export function Nocturne(props: InvitationProps) {
  const { content, guestName, initiallyOpen, children } = props;
  const hasGallery = content.media.length > 0;
  const hasStory = Boolean(content.story);
  const hasWelcome = Boolean(content.welcome?.trim());
  const hasPrayer = Boolean(content.prayer?.trim());
  const hasIntro = hasWelcome || hasPrayer;
  return <main className={'invitation nocturne ' + styles.theme}>
    <ThemeMotion rules={motionRules}><InvitationOpening initiallyOpen={initiallyOpen} labels={props.labels} navigation={<ChapterNav ariaLabel={props.labels.navAria} items={[...(hasWelcome ? [{href:'#salam',label:props.labels.navWelcome}] : []),{href:'#mempelai',label:props.labels.navCouple},{href:'#acara',label:props.labels.navEvents},{href:'#ucapan',label:props.labels.navResponses}]} />} cover={<>
      <div className="monogram" aria-hidden="true">✦</div>
      <Cover content={content} guestName={guestName} labels={props.labels} />
    </>}>
      {hasWelcome && <section className="invitation-section experience-welcome" id="salam"><Welcome {...props}/></section>}
      <section className="invitation-section experience-people" id="mempelai"><Couple {...props}/></section><section className="invitation-section experience-ceremony" id="acara"><Events {...props}/></section>{hasGallery && <section className="invitation-section experience-memories" id="galeri"><Gallery {...props}/></section>}{hasStory && <section className="invitation-section experience-tale" id="kisah"><Story {...props}/></section>}{hasPrayer && <section className="invitation-section experience-prayer"><Prayer {...props}/></section>}
      <section className="invitation-section experience-guestbook" id="ucapan"><h2>{props.labels.responseHeading}</h2>{children}</section>
      <section className="invitation-section experience-gift"><Gift {...props}/></section>
      <footer className="invitation-section experience-footer"><Thanks {...props}/></footer>
    </InvitationOpening></ThemeMotion>
  </main>;
}
