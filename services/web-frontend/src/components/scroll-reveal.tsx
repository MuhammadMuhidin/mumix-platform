'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Content remains visible without JavaScript, observer support, or reduced-motion permission. */
export function ScrollReveal({ children, className, as = 'main' }: { children: ReactNode; className: string; as?: 'main' | 'div' }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const container = root.current;
    if (!container || !('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const targets = Array.from(container.querySelectorAll<HTMLElement>('[data-reveal]'));
    const observer = new IntersectionObserver((entries, instance) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-revealed');
        instance.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -48px 0px', threshold: 0.08 });

    for (const target of targets) {
      // Do not hide content that is already visible when React hydrates.
      if (target.getBoundingClientRect().top < window.innerHeight * 0.9) continue;
      target.classList.add('will-reveal');
      observer.observe(target);
    }

    return () => {
      observer.disconnect();
      for (const target of targets) target.classList.remove('will-reveal', 'is-revealed');
    };
  }, [children]);

  if (as === 'div') return <div ref={(node) => { root.current = node; }} className={className}>{children}</div>;
  return <main ref={root} className={className}>{children}</main>;
}
