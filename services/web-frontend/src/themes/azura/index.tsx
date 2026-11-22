import { InvitationOpening } from '../invitation-opening';
import type { InvitationProps } from '../invitation';
import { Cover, Welcome, Prayer, Couple, Events, Gallery, Story, Gift, Thanks, ChapterNav } from '../experience-parts';
import styles from './style.module.css';

/** Isolated art direction and composition for azura; business state remains shared. */
export function Azura(props: InvitationProps) {
  const { content, guestName, initiallyOpen, children } = props;
  const hasGallery = content.media.length > 0;
  const hasStory = Boolean(content.story);
  return <main className={`invitation ${d.id} ${styles.theme}`}>
    <InvitationOpening initiallyOpen={initiallyOpen} cover={<>
      <div className="postmark" aria-hidden="true">✳ POSTCARD · WITH LOVE ✳</div>
      <Cover content={content} guestName={guestName}><p className="experience-tagline">Together, Wherever</p></Cover>
    </>}>
      <ChapterNav items={[{href:'#salam',label:'Welcome'},{href:'#acara',label:'Itinerary'},{href:'#galeri',label:'Postcards'},{href:'#ucapan',label:'Reply'}]} />
      <section className="invitation-section experience-welcome" id="salam"><Welcome {...props}/><Prayer {...props}/></section>
      <section className="invitation-section experience-ceremony" id="acara"><Events {...props}/></section><section className="invitation-section experience-people" id="mempelai"><Couple {...props}/></section>{hasGallery && <section className="invitation-section experience-memories" id="galeri"><Gallery {...props}/></section>}{hasStory && <section className="invitation-section experience-tale" id="kisah"><Story {...props}/></section>}
      <section className="invitation-section experience-guestbook" id="ucapan"><p className="eyebrow">Your presence matters</p><h2>Konfirmasi &amp; Ucapan</h2>{children}</section>
      <section className="invitation-section experience-gift"><Gift {...props}/></section>
      <footer className="invitation-section experience-footer"><Thanks {...props}/></footer>
    </InvitationOpening>
  </main>;
}
