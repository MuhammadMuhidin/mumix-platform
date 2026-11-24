'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Art-only, inert scene unique to botanical. Every motif loops independently. */
const artwork: Record<'butterfly' | 'flower' | 'leaf' | 'bird' | 'sprig' | 'glint', ReactNode> = {
  "sprig": <svg viewBox="0 0 100 140" fill="none" aria-hidden="true" focusable="false"><path d="M8 136Q24 68 94 6M31 87Q51 66 83 65M42 63Q28 39 32 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/><g fill="currentColor" fillOpacity=".65"><path d="M23 106Q1 91 8 72Q31 78 23 106Z"/><path d="M37 83Q48 51 70 55Q66 77 37 83Z"/><path d="M48 56Q25 43 31 25Q49 30 48 56Z"/><path d="M67 35Q76 10 96 6Q94 29 67 35Z"/><path d="M55 76Q73 54 85 65Q80 80 55 76Z"/></g><g fill="#fffdf5" stroke="#b99b62" strokeWidth=".8"><circle cx="32" cy="20" r="7"/><circle cx="83" cy="65" r="6"/></g><g fill="#b99b62"><circle cx="32" cy="20" r="2"/><circle cx="83" cy="65" r="2"/></g></svg>,
  "glint": <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><circle cx="32" cy="32" r="13" fill="currentColor" fillOpacity=".12"/><circle cx="32" cy="32" r="5" fill="currentColor"/><path d="M32 13v38M13 32h38" stroke="currentColor" strokeWidth="1.2" opacity=".5"/></svg>,
  "butterfly": <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M31 32C24 13 12 8 6 19c-4 10 6 20 18 20-12 4-13 14-4 17 7 2 11-10 12-20Z" fill="currentColor" fillOpacity=".36"/><path d="M33 32c7-19 19-24 25-13 4 10-6 20-18 20 12 4 13 14 4 17-7 2-11-10-12-20Z" fill="currentColor" fillOpacity=".28"/><path d="M32 26v25M30 27l-6-9M34 27l6-9"/></svg>,
  "flower": <svg viewBox="0 0 64 64" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false"><g fill="currentColor" fillOpacity=".36"><ellipse cx="32" cy="18" rx="8" ry="13"/><ellipse cx="32" cy="46" rx="8" ry="13"/><ellipse cx="18" cy="32" rx="13" ry="8"/><ellipse cx="46" cy="32" rx="13" ry="8"/></g><circle cx="32" cy="32" r="6" fill="currentColor" fillOpacity=".8"/></svg>,
  "leaf": <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M14 53C1 17 28 3 58 9 54 43 40 62 14 53Z" fill="currentColor" fillOpacity=".24"/><path d="M10 59C21 35 36 23 55 12M28 34l-8-12M35 26l14 2"/></svg>,
  "bird": <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M3 36Q17 16 32 34Q46 12 61 29Q49 27 35 47Q28 36 18 39Q8 39 3 36Z" fill="currentColor" fillOpacity=".36"/><path d="M9 37Q24 23 33 38Q44 21 56 27"/></svg>,
};
const motifs = ["butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","butterfly","leaf","butterfly"] as const;

export function BotanicalAtmosphere({ chapter }: { chapter?: string } = {}) {
  const root = useRef<HTMLDivElement>(null);
  // A single observer for all chapter layers, mounted only by the cover.
  useEffect(() => {
    if (chapter || !('IntersectionObserver' in window)) return;
    const invitation = root.current?.closest<HTMLElement>('.invitation.botanical');
    if (!invitation) return;
    const scenes = Array.from(invitation.querySelectorAll<HTMLElement>('.theme-atmosphere'));
    const parents = scenes.map(scene => scene.parentElement).filter((parent): parent is HTMLElement => parent !== null);
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.setAttribute('data-garden-active', 'true');
        else entry.target.removeAttribute('data-garden-active');
      }
    });
    for (const parent of parents) observer.observe(parent);
    invitation.setAttribute('data-garden-observed', 'true');
    const syncVisibility = () => invitation.toggleAttribute('data-garden-hidden', document.hidden);
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
      invitation.removeAttribute('data-garden-observed');
      invitation.removeAttribute('data-garden-hidden');
      for (const parent of parents) parent.removeAttribute('data-garden-active');
    };
  }, [chapter]);

  const casts: Record<string, readonly (keyof typeof artwork)[]> = {
    salam: ['sprig','flower','leaf','glint'],
    mempelai: ['sprig','butterfly','flower','leaf'],
    acara: ['sprig','glint','leaf','flower'],
    galeri: ['leaf','sprig','butterfly','glint'],
    kisah: ['sprig','glint','glint','leaf'],
    ucapan: ['flower','sprig','leaf','glint'],
    hadiah: ['sprig','glint','flower','leaf'],
    penutup: ['glint','sprig','glint','butterfly'],
  };
  const cast = casts[chapter ?? ''] ?? motifs;
  const selectedMotifs = chapter
    ? Array.from({ length: 16 }, (_, index) => cast[index % cast.length])
    : motifs.map((motif, index) => index === 0 || index === 2 ? 'sprig' as const : motif);
  return <div ref={root} className={chapter ? 'theme-atmosphere theme-atmosphere--section' : 'theme-atmosphere'}
    data-chapter={chapter} aria-hidden="true">
    {selectedMotifs.map((motif, index) =>
      <span className={'theme-atmosphere-item theme-atmosphere-item--' + motif} key={index}>
        {artwork[motif]}
      </span>
    )}
  </div>;
}
