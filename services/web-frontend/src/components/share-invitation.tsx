'use client';

import { useId, useRef, useState } from 'react';
import { guestNameLimit } from '@/lib/guest-name';
import { buildInvitationShare } from '@/lib/invitation-share';
import styles from './share-invitation.module.css';

export function ShareInvitation({ slug, couple }: { slug: string; couple: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useId();
  const description = useId();
  const [origin, setOrigin] = useState('');
  const [name, setName] = useState('');
  const share = origin ? buildInvitationShare(origin, slug, couple, name) : null;

  return <>
    <button ref={trigger} type="button" className={styles.trigger} onClick={() => {
      setName('');
      setOrigin(window.location.origin);
      dialog.current?.showModal();
    }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 11.5a9 9 0 0 1-9 9 9 9 0 0 1-4-.9L3 21l1.4-4.7a9 9 0 1 1 16.6-4.8Z"/><path d="M8.5 8c.8 3.8 3.7 6.7 7.5 7.5l1.1-2.2-2.7-1.3-1 1a7 7 0 0 1-2.4-2.4l1-1-1.3-2.7L8.5 8Z"/>
      </svg>
      Bagikan via WhatsApp
    </button>
    <dialog ref={dialog} className="mumix-dialog" aria-labelledby={title} aria-describedby={description}
      onClose={() => { setName(''); trigger.current?.focus({ preventScroll: true }); }}>
      <h2 id={title}>Bagikan via WhatsApp</h2>
      <p id={description}>Masukkan nama tamu yang akan ditampilkan pada undangan, lalu pilih kontak di WhatsApp.</p>
      <label>Nama tamu<input value={name} onChange={event => setName(event.target.value)}
        autoFocus required maxLength={guestNameLimit} placeholder="Contoh: Bapak Andi & Ibu" /></label>
      {share && <div className={styles.preview}><strong>Pratinjau pesan</strong><p>{share.message}</p></div>}
      <div className="actions">
        <button type="button" className="quiet" onClick={() => dialog.current?.close()}>Batal</button>
        {share ? <a className="button" href={share.href} target="_blank" rel="noopener noreferrer">Lanjutkan ke WhatsApp</a>
          : <button type="button" disabled>Lanjutkan ke WhatsApp</button>}
      </div>
    </dialog>
  </>;
}
