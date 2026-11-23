'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

const adminLinks = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin?panel=pelanggan', label: 'Data Pelanggan' },
  { href: '/admin?panel=tema', label: 'Penetapan Tema' },
  { href: '/admin?panel=data-tema', label: 'Data Tema' },
  { href: '/admin?panel=undangan', label: 'Pantau Undangan' },
];

function AdminLinks({ current, onNavigate }: { current?: string; onNavigate?: () => void }) {
  return <nav aria-label="Bagian dashboard admin">
    {adminLinks.map(({ href, label }) =>
      <Link key={href} href={href} onClick={onNavigate} aria-current={current === href ? 'page' : undefined}>
        {label}
      </Link>)}
  </nav>;
}

/** Responsive admin navigation: fixed sidebar on desktop, accessible drawer on phones. */
export function AdminSidebar({ current }: { current?: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const activeLabel = adminLinks.find(({ href }) => href === current)?.label ?? 'Dashboard';

  useEffect(() => {
    const media = window.matchMedia('(max-width: 44rem)');
    const closeOnDesktop = () => {
      if (!media.matches) setOpen(false);
    };
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const triggerButton = trigger.current;
    document.body.style.overflow = 'hidden';
    drawer.current?.querySelector<HTMLButtonElement>('.mumix-admin-drawer-close')?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !drawer.current) return;
      const focusables = [...drawer.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')];
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      triggerButton?.focus();
    };
  }, [open]);

  return (
    <div className="mumix-admin-sidebar-container">
      <div className="mumix-admin-mobile-toolbar">
        <button ref={trigger} type="button" className="mumix-admin-menu-button"
          aria-label="Buka menu admin" aria-controls="mumix-admin-mobile-drawer"
          aria-expanded={open} onClick={() => setOpen(true)}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>Menu</span>
        </button>
        <span className="mumix-admin-current-panel">{activeLabel}</span>
      </div>

      <aside className="mumix-sidebar mumix-admin-desktop-sidebar">
        <AdminLinks current={current} />
      </aside>

      {open && <button type="button" className="mumix-admin-sidebar-backdrop"
        aria-label="Tutup menu admin" onClick={() => setOpen(false)} />}

      <aside ref={drawer} id="mumix-admin-mobile-drawer" role="dialog" aria-modal="true"
        aria-label="Menu admin" hidden={!open} className="mumix-sidebar mumix-admin-mobile-drawer">
        <div className="mumix-admin-drawer-header">
          <strong>Menu Admin</strong>
          <button type="button" className="mumix-admin-drawer-close"
            aria-label="Tutup panel admin" onClick={() => setOpen(false)}>
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <AdminLinks current={current} onNavigate={() => setOpen(false)} />
      </aside>
    </div>
  );
}
