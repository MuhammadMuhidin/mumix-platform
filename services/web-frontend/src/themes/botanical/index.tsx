import { InvitationOpening } from '../invitation-opening';
import type { InvitationProps } from '../invitation';
import { Cover, Welcome, Prayer, Couple, Events, Gallery, Story, Gift, Thanks, ChapterNav } from '../experience-parts';
import styles from './style.module.css';
import { ThemeMotion } from '../theme-motion';

/** Isolated art direction and composition for botanical; business state remains shared. */
export function Botanical(props: InvitationProps) {
  const { content, guestName, initiallyOpen, children } = props;
  const hasGallery = content.media.length > 0;
  const hasStory = Boolean(content.story);
  return <main className={'invitation botanical ' + styles.theme}>
    <ThemeMotion theme="botanical"><InvitationOpening initiallyOpen={initiallyOpen} cover={<>
      <div className="gardenSeal" aria-hidden="true">✿</div>
      <Cover content={content} guestName={guestName}><p className="experience-tagline">Taman Kisah Kita</p></Cover>
    </>}>
      <ChapterNav items={[{href:'#salam',label:'Salam'},{href:'#mempelai',label:'Mempelai'},{href:'#acara',label:'Acara'},{href:'#ucapan',label:'Ucapan'}]} />
      <section className="invitation-section experience-welcome" id="salam"><Welcome {...props}/><Prayer {...props}/></section>
      <section className="invitation-section experience-people" id="mempelai"><Couple {...props}/></section><section className="invitation-section experience-ceremony" id="acara"><Events {...props}/></section>{hasGallery && <section className="invitation-section experience-memories" id="galeri"><Gallery {...props}/></section>}{hasStory && <section className="invitation-section experience-tale" id="kisah"><Story {...props}/></section>}
      <section className="invitation-section experience-guestbook" id="ucapan"><p className="eyebrow">Kehadiran Anda Berarti</p><h2>Konfirmasi &amp; Ucapan</h2>{children}</section>
      <section className="invitation-section experience-gift"><Gift {...props}/></section>
      <footer className="invitation-section experience-footer"><Thanks {...props}/></footer>
    </InvitationOpening></ThemeMotion>
  </main>;
}
