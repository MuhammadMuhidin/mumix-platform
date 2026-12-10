'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { initScrollReveal } from './scroll-reveal-engine.mjs';
import './scroll-reveal.css';

export function ScrollReveal({ children, className, as = 'main' }: { children: ReactNode; className: string; as?: 'main' | 'div' }) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => initScrollReveal(root.current), [children]);
  if (as === 'div') return <div ref={(node) => { root.current = node; }} className={className}>{children}</div>;
  return <main ref={root} className={className}>{children}</main>;
}
