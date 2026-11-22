import { InvitationOpening } from '../invitation-opening';
import type { InvitationProps } from '../invitation';
import { Cover, Welcome, Prayer, Couple, Events, Gallery, Story, Gift, Thanks, ChapterNav } from '../experience-parts';
import styles from './style.module.css';
import { motionRules } from './motion';
import './legacy.css';
import './decorations.css';
import './motion.css';
import { ThemeMotion } from '../theme-motion';

/** Isolated art direction and composition for ivory-studio; business state remains shared. */
export function IvoryStudio(props: InvitationProps) {
  const { content, guestName, initiallyOpen, children } = props;
  const hasGallery = content.media.length > 0;
  const hasStory = Boolean(content.story);
  return <main className={'invitation ivory-studio ' + styles.theme}>
    <ThemeMotion rules={motionRules}><InvitationOpening initiallyOpen={initiallyOpen} labels={props.labels} cover={<>
      <div className="issue" aria-hidden="true">{props.labels.heroDetail}</div>
      <Cover content={content} guestName={guestName} labels={props.labels}><p className="experience-tagline">{props.labels.heroTagline}</p></Cover>
    </>}>
      <ChapterNav ariaLabel={props.labels.navAria} items={[{href:'#salam',label:props.labels.navWelcome},{href:'#galeri',label:props.labels.navGallery},{href:'#acara',label:props.labels.navEvents},{href:'#ucapan',label:props.labels.navResponses}]} />
      <section className="invitation-section experience-welcome" id="salam"><Welcome {...props}/></section>
      {hasGallery && <section className="invitation-section experience-memories" id="galeri"><Gallery {...props}/></section>}<section className="invitation-section experience-people" id="mempelai"><Couple {...props}/></section><section className="invitation-section experience-ceremony" id="acara"><Events {...props}/></section>{hasStory && <section className="invitation-section experience-tale" id="kisah"><Story {...props}/></section>}<section className="invitation-section experience-prayer"><Prayer {...props}/></section>
      <section className="invitation-section experience-guestbook" id="ucapan"><p className="eyebrow">{props.labels.presenceEyebrow}</p><h2>{props.labels.responseHeading}</h2>{children}</section>
      <section className="invitation-section experience-gift"><Gift {...props}/></section>
      <footer className="invitation-section experience-footer"><Thanks {...props}/></footer>
    </InvitationOpening></ThemeMotion>
  </main>;
}
