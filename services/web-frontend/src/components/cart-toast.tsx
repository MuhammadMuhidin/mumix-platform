'use client';

import Link from 'next/link';
import { createPortal } from 'react-dom';

export function CartToast({ message, href, linkLabel, onClose }: {
  message: string;
  href: string;
  linkLabel: string;
  onClose: () => void;
}) {
  // Mounted only after a client-side cart action. The portal escapes catalog
  // clipping/stacking contexts and stays attached to the actual viewport.
  return createPortal(
    <div className="mumix-cart-toast">
      <span className="mumix-cart-toast-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg>
      </span>
      <div className="mumix-cart-toast-copy">
        <span role="status">{message}</span>
        <Link href={href}>{linkLabel} <span aria-hidden="true">↗</span></Link>
      </div>
      <button type="button" className="mumix-cart-toast-close" aria-label="Tutup notifikasi" onClick={onClose}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </div>,
    document.body,
  );
}
