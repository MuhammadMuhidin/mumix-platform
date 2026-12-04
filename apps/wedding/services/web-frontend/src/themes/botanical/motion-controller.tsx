'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { motionRules } from './motion';

/** One observer, stable section geometry, no permanently hidden content. */
export function BotanicalMotion({children}: {children:ReactNode}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    const invitation = root?.closest<HTMLElement>('.invitation.botanical');
    if (!root || !invitation || !('IntersectionObserver' in window)) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const chapters = [...root.querySelectorAll<HTMLElement>('.invitation-hero, .invitation-section')];
    const targets = new Map<HTMLElement,string>();
    for (const rule of motionRules) for (const el of root.querySelectorAll<HTMLElement>(rule.selector)) targets.set(el,rule.name);
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        const active = entry.isIntersecting && entry.intersectionRect.height > 0;
        if (chapters.includes(el)) {
          if (active) el.setAttribute('data-garden-active','true');
          else el.removeAttribute('data-garden-active');
        }
        const name = targets.get(el);
        if (name) {
          // Reveal only once per entry. Do not hide text while scrolling,
          // and avoid transformed targets changing their own observation state.
          const ready = active && (entry.intersectionRatio >= .65 || entry.intersectionRect.height >= 96);
          if (ready && !media.matches) {
            if (!el.hasAttribute('data-garden-reveal')) el.setAttribute('data-garden-reveal',name);
          } else if (!active || media.matches) el.removeAttribute('data-garden-reveal');
        }
      }
    }, { rootMargin:'0px 0px -12% 0px', threshold:[0, .1, .25, .4, .65, 1] });
    invitation.setAttribute('data-garden-observed','');
    for (const el of [...chapters,...targets.keys()]) observer.observe(el);
    const syncVisibility = () => invitation.toggleAttribute('data-garden-hidden',document.hidden);
    const syncMotion = () => {
      if (media.matches) for (const el of targets.keys()) el.removeAttribute('data-garden-reveal');
      else for (const el of targets.keys()) { observer.unobserve(el); observer.observe(el); }
    };
    syncVisibility();
    document.addEventListener('visibilitychange',syncVisibility);
    media.addEventListener('change',syncMotion);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange',syncVisibility);
      media.removeEventListener('change',syncMotion);
      invitation.removeAttribute('data-garden-observed');
      invitation.removeAttribute('data-garden-hidden');
      for (const el of chapters) el.removeAttribute('data-garden-active');
      for (const el of targets.keys()) el.removeAttribute('data-garden-reveal');
    };
  },[]);
  return <div ref={ref} className="experience-motion-root">{children}</div>;
}
