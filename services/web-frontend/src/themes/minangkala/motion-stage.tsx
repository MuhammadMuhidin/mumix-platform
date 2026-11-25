'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { motionRules } from './motion';

export function MinangkalaMotion({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || !('IntersectionObserver' in window)) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (preference.matches) return;
    const tracked = new Set<HTMLElement>();
    const scenes = new Set<HTMLElement>();
    const reveal = (node: HTMLElement) => {
      node.dataset.minangkalaShown = 'true';
      observer.unobserve(node);
    };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) reveal(entry.target as HTMLElement);
      }
    }, { threshold: 0.01, rootMargin: '0px 0px -3% 0px' });
    const sceneObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        (entry.target as HTMLElement).dataset.minangkalaActive = String(entry.isIntersecting);
      }
    }, { rootMargin: '100px 0px' });
    function scan() {
      for (const node of tracked) {
        if (!root!.contains(node)) { observer.unobserve(node); tracked.delete(node); }
      }
      for (const { selector, name } of motionRules) {
        root!.querySelectorAll<HTMLElement>(selector).forEach((node, index) => {
          if (tracked.has(node)) return;
          tracked.add(node);
          node.dataset.minangkalaReveal = name;
          node.dataset.minangkalaDelay = String(index % 5);
          observer.observe(node);
        });
      }
      root!.querySelectorAll<HTMLElement>('.invitation-hero, .invitation-section').forEach(node => {
        if (scenes.has(node)) return;
        scenes.add(node);
        node.dataset.minangkalaActive = 'false';
        sceneObserver.observe(node);
      });
    }
    let scheduled = 0;
    const mutation = new MutationObserver(records => {
      if (!records.some(record => [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === Node.ELEMENT_NODE))) return;
      if (!scheduled) scheduled = window.requestAnimationFrame(() => { scheduled = 0; scan(); });
    });
    function onFocus(event: FocusEvent) {
      if (!(event.target instanceof HTMLElement)) return;
      let node: HTMLElement | null = event.target;
      while (node && node !== root) {
        if (tracked.has(node)) reveal(node);
        node = node.parentElement;
      }
    }
    function onPreference() {
      if (preference.matches) {
        delete root!.dataset.minangkalaReady;
        tracked.forEach(reveal);
      }
    }
    scan();
    root.dataset.minangkalaReady = 'true';
    mutation.observe(root, { childList: true, subtree: true });
    root.addEventListener('focusin', onFocus);
    preference.addEventListener('change', onPreference);
    return () => {
      observer.disconnect(); sceneObserver.disconnect(); mutation.disconnect();
      if (scheduled) window.cancelAnimationFrame(scheduled);
      root.removeEventListener('focusin', onFocus);
      preference.removeEventListener('change', onPreference);
      delete root.dataset.minangkalaReady;
      tracked.forEach(node => { delete node.dataset.minangkalaReveal; delete node.dataset.minangkalaShown; delete node.dataset.minangkalaDelay; });
      scenes.forEach(node => { delete node.dataset.minangkalaActive; });
    };
  }, []);
  return <div ref={ref} className="experience-motion-root">{children}</div>;
}
