'use client';

import { useEffect, useState } from 'react';

/** Navigasi melayang hanya untuk bagian yang benar-benar tersedia. */
export function ChapterNav({ items, ariaLabel }: { items: { href: string; label: string }[]; ariaLabel: string }) {
  const [active, setActive] = useState(items[0]?.href ?? '');

  useEffect(() => {
    const onHashChange = () => {
      const fromHash = items.find(item => item.href === window.location.hash);
      if (fromHash) setActive(fromHash.href);
    };
    window.addEventListener('hashchange', onHashChange);
    if (!('IntersectionObserver' in window)) {
      return () => window.removeEventListener('hashchange', onHashChange);
    }
    const observer = new IntersectionObserver((entries) => {
      const current = entries.filter(entry => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (current) setActive('#' + current.target.id);
    }, { rootMargin: '-15% 0px -65% 0px', threshold: 0 });
    for (const item of items) {
      const section = document.getElementById(item.href.slice(1));
      if (section) observer.observe(section);
    }
    return () => {
      observer.disconnect();
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [items]);

  return <nav className="experience-nav" aria-label={ariaLabel}>
    {items.map(item => <a key={item.href} href={item.href}
      aria-current={active === item.href ? 'location' : undefined}
      onClick={() => setActive(item.href)}>
      <span className="experience-nav-dot" aria-hidden="true" />
      <span>{item.label}</span>
    </a>)}
  </nav>;
}
