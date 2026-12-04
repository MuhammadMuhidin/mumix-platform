'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { motionRules } from './motion';

/** Observe stable chapters; reveal each content target at most once per chapter visit.
 * Unobserve a target before changing its geometry so motion cannot trigger itself. */
export function BotanicalMotion({children}: {children:ReactNode}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    const invitation = root?.closest<HTMLElement>('.invitation.botanical');
    if (!root || !invitation || !('IntersectionObserver' in window)) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const chapters = [...root.querySelectorAll<HTMLElement>('.invitation-hero, .invitation-section')];
    const groups = new Map(chapters.map(chapter => [chapter, new Map<HTMLElement,string>()]));
    const owners = new Map<HTMLElement,HTMLElement>();
    for (const rule of motionRules) for (const el of root.querySelectorAll<HTMLElement>(rule.selector)) {
      const chapter = el.closest<HTMLElement>('.invitation-hero, .invitation-section');
      if (!chapter || owners.has(el)) continue;
      const group = groups.get(chapter);
      if (!group) continue;
      group.set(el,rule.name);
      owners.set(el,chapter);
    }
    const active = new Set<HTMLElement>();
    const pending = new Set<HTMLElement>();
    const observer = new IntersectionObserver(entries => {
      // Process chapter lifecycle first. Ignore stale target entries after a chapter exits.
      for (const entry of entries) {
        const chapter = entry.target as HTMLElement;
        const group = groups.get(chapter);
        if (!group) continue;
        if (entry.isIntersecting) {
          if (active.has(chapter)) continue;
          active.add(chapter);
          chapter.setAttribute('data-garden-active','true');
          for (const el of group.keys()) { pending.add(el); observer.observe(el); }
        } else if (active.delete(chapter)) {
          chapter.removeAttribute('data-garden-active');
          for (const el of group.keys()) {
            pending.delete(el);
            observer.unobserve(el);
            el.removeAttribute('data-garden-reveal');
          }
        }
      }
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        const chapter = owners.get(el);
        if (!chapter || !active.has(chapter) || !pending.has(el) || !entry.isIntersecting) continue;
        pending.delete(el);
        observer.unobserve(el);
        // Start near the viewport edge, not after the content is already centered.
        // Never replay while the chapter remains visible, even during rapid scrolling.
        const motion = groups.get(chapter)?.get(el);
        if (motion !== undefined && !media.matches && !document.hidden) el.setAttribute('data-garden-reveal', motion);
      }
    }, { rootMargin:'8% 0px 8% 0px', threshold:0 });
    invitation.setAttribute('data-garden-observed','');
    for (const chapter of chapters) observer.observe(chapter);
    const syncVisibility = () => invitation.toggleAttribute('data-garden-hidden',document.hidden);
    // A preference change must not suddenly animate already-visible text.
    const syncMotion = () => {
      if (media.matches) for (const el of owners.keys()) el.removeAttribute('data-garden-reveal');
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
      for (const chapter of chapters) chapter.removeAttribute('data-garden-active');
      for (const el of owners.keys()) el.removeAttribute('data-garden-reveal');
    };
  },[]);
  return <div ref={ref} className="experience-motion-root">{children}</div>;
}
