import type { ReactNode } from 'react';

/** Art-only, inert scene unique to botanical. Every motif loops independently. */
const artwork: Record<'butterfly' | 'flower' | 'leaf' | 'bird', ReactNode> = {
  "butterfly": <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M31 32C24 13 12 8 6 19c-4 10 6 20 18 20-12 4-13 14-4 17 7 2 11-10 12-20Z" fill="currentColor" fillOpacity=".36"/><path d="M33 32c7-19 19-24 25-13 4 10-6 20-18 20 12 4 13 14 4 17-7 2-11-10-12-20Z" fill="currentColor" fillOpacity=".28"/><path d="M32 26v25M30 27l-6-9M34 27l6-9"/></svg>,
  "flower": <svg viewBox="0 0 64 64" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false"><g fill="currentColor" fillOpacity=".36"><ellipse cx="32" cy="18" rx="8" ry="13"/><ellipse cx="32" cy="46" rx="8" ry="13"/><ellipse cx="18" cy="32" rx="13" ry="8"/><ellipse cx="46" cy="32" rx="13" ry="8"/></g><circle cx="32" cy="32" r="6" fill="currentColor" fillOpacity=".8"/></svg>,
  "leaf": <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M14 53C1 17 28 3 58 9 54 43 40 62 14 53Z" fill="currentColor" fillOpacity=".24"/><path d="M10 59C21 35 36 23 55 12M28 34l-8-12M35 26l14 2"/></svg>,
  "bird": <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M3 36Q17 16 32 34Q46 12 61 29Q49 27 35 47Q28 36 18 39Q8 39 3 36Z" fill="currentColor" fillOpacity=".36"/><path d="M9 37Q24 23 33 38Q44 21 56 27"/></svg>,
};
const motifs = ["butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","bird","butterfly","flower","leaf","butterfly","leaf","butterfly"] as const;

export function BotanicalAtmosphere({ chapter }: { chapter?: string } = {}) {
  // Slightly different decorative cast for every chapter; cover retains all its motifs.
  const offsets: Record<string, number> = {"salam":0,"mempelai":6,"acara":12,"galeri":18,"kisah":23,"doa":27,"ucapan":9,"hadiah":15,"penutup":20};
  const selectedMotifs = chapter
    ? Array.from({ length: 16 }, (_, index) => motifs[(index + (offsets[chapter] ?? 0)) % motifs.length])
    : motifs;
  return <div className={chapter ? 'theme-atmosphere theme-atmosphere--section' : 'theme-atmosphere'}
    data-chapter={chapter} aria-hidden="true">
    {selectedMotifs.map((motif, index) =>
      <span className={'theme-atmosphere-item theme-atmosphere-item--' + motif} key={index}>
        {artwork[motif]}
      </span>
    )}
  </div>;
}
