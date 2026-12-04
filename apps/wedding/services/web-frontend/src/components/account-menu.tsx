'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { logout } from '@/lib/auth-actions';

export function AccountMenu({ email, area }: { email: string; area: 'admin' | 'customer' }) {
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const initial = email.trim().charAt(0).toLocaleUpperCase('id-ID') || (area === 'admin' ? 'A' : 'P');
  const roleLabel = area === 'admin' ? 'Administrator' : 'Pelanggan';

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return <div className="mumix-account-menu" ref={container}>
    <button ref={trigger} type="button" className="mumix-account-avatar"
      aria-label="Buka menu akun" aria-expanded={open} aria-controls={popoverId}
      onClick={() => setOpen(value => !value)}>
      <span aria-hidden="true">{initial}</span>
    </button>

    {open && <div id={popoverId} className="mumix-account-popover" role="group" aria-label="Menu akun">
      <div className="mumix-account-summary">
        <span className="mumix-account-summary-avatar" aria-hidden="true">{initial}</span>
        <div className="mumix-account-summary-text">
          <strong>{roleLabel}</strong>
          <span className="mumix-account-email" title={email}>{email}</span>
        </div>
      </div>
      <div className="mumix-account-divider" />
      <form action={logout.bind(null, area === 'admin' ? 'ADMIN' : 'CUSTOMER')}>
        <button type="submit" className="mumix-account-logout">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
            aria-hidden="true">
            <path d="M10 17l5-5-5-5M15 12H3" />
            <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
          </svg>
          Keluar
        </button>
      </form>
    </div>}
  </div>;
}
