'use client';

import { useEffect, useRef } from 'react';
import { initScrollReveal } from './scroll-reveal.mjs';
import './scroll-reveal.css';

/** @param {{children: import('react').ReactNode, className: string}} props */
export function ScrollReveal({ children, className }) {
  const root = useRef(null);
  useEffect(() => initScrollReveal(root.current), [children]);
  return <div ref={root} className={className}>{children}</div>;
}
