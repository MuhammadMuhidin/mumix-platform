import { InvitationOpening } from '../invitation-opening';
import type { InvitationProps } from '../invitation';
import { Cover, Welcome, Prayer, Couple, Events, Gallery, Story, Gift, Thanks, ChapterNav } from '../experience-parts';
import styles from './style.module.css';
import { ThemeMotion } from '../theme-motion';

/** Isolated art direction and composition for ivory-studio; business state remains shared. */
export function IvoryStudio(props: InvitationProps) {
  const { content, guestName, initiallyOpen, children } = props;
  const hasGallery = content.media.length > 0;
  const hasStory = Boolean(content.story);
  return <main className={'invitation ivory-studio ' + styles.theme}>
    <ThemeMotion theme="ivory-studio"><InvitationOpening initiallyOpen={initiallyOpen} cover={<>
      <div className="issue" aria-hidden="true">EDISI PERNIKAHAN · NO. 01</div>
      <Cover content={content} guestName={guestName}><p className="experience-tagline">Dua Nama, Satu Cerita</p></Cover>
    </>}>
      <ChapterNav items={[{href:'#salam',label:'01 — Pembuka'},{href:'#galeri',label:'02 — Galeri'},{href:'#acara',label:'03 — Acara'},{href:'#ucapan',label:'04 — Konfirmasi'}]} />
      <section className="invitation-section experience-welcome" id="salam"><Welcome {...props}/></section>
      {hasGallery && <section className="invitation-section experience-memories" id="galeri"><Gallery {...props}/></section>}<section className="invitation-section experience-people" id="mempelai"><Couple {...props}/></section><section className="invitation-section experience-ceremony" id="acara"><Events {...props}/></section>{hasStory && <section className="invitation-section experience-tale" id="kisah"><Story {...props}/></section>}<section className="invitation-section experience-prayer"><Prayer {...props}/></section>
      <section className="invitation-section experience-guestbook" id="ucapan"><p className="eyebrow">Kehadiran Anda Berarti</p><h2>Konfirmasi &amp; Ucapan</h2>{children}</section>
      <section className="invitation-section experience-gift"><Gift {...props}/></section>
      <footer className="invitation-section experience-footer"><Thanks {...props}/></footer>
    </InvitationOpening></ThemeMotion>
  </main>;
}
