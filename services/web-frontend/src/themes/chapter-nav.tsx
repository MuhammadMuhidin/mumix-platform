'use client';

import { useEffect, useRef, useState } from 'react';

/** Demo and LIVE share the same viewport-based active section and navigable anchors. */
export function ChapterNav({ items, ariaLabel }: { items: { href: string; label: string }[]; ariaLabel: string }) {
  const navRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState('');

  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>(
      '.invitation-open-content .invitation-section',
    ));
    let frame: number | null = null;

    function updateActive() {
      frame = null;
      const marker = window.innerHeight * 0.35;
      const visible = sections.find((section) => {
        const bounds = section.getBoundingClientRect();
        return bounds.top <= marker && bounds.bottom > marker;
      });
      const href = visible?.id ? '#' + visible.id : '';
      setActive((current) => current === href ? current : href);
    }

    function scheduleUpdate() {
      if (frame === null) frame = window.requestAnimationFrame(updateActive);
    }

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    scheduleUpdate();
    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [items]);

  useEffect(() => {
    if (!active) return;
    const nav = navRef.current;
    const link = [...(nav?.querySelectorAll<HTMLAnchorElement>('a') ?? [])]
      .find((item) => item.getAttribute('href') === active);
    if (!nav || !link) return;

    // Scroll only the floating bar; scrollIntoView would also scroll the invitation.
    const left = link.offsetLeft + link.offsetWidth / 2 - nav.clientWidth / 2;
    nav.scrollTo({
      left,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [active]);

  return <nav ref={navRef} className="experience-nav" aria-label={ariaLabel}>
    {items.map(item => <a key={item.href} href={item.href}
      aria-current={active === item.href ? 'location' : undefined}
      onClick={(event) => {
        // Prevent the touch focus/hover trail without removing keyboard focus styles.
        if (event.detail > 0) event.currentTarget.blur();
      }}>
      <span className="experience-nav-dot" aria-hidden="true" />
      <span>{item.label}</span>
    </a>)}
  </nav>;
}
