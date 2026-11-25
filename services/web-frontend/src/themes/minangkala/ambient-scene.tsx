import type { ReactNode } from 'react';

const motifs: Record<string, ReactNode> = {
  leaf: <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M7 40C2 15 21 5 42 6c-2 24-16 38-35 34Z"/><path d="M7 40 34 14M17 30l-3-11m13 1 11 1"/></svg>,
  bloom: <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.2"><path d="M24 23C5 5 4 24 15 27 1 37 18 45 24 31c7 14 23 6 10-4C45 24 43 5 24 23Z"/><circle cx="24" cy="27" r="4"/><path d="M24 31v12"/></svg>,
  bird: <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 24q12-13 21 5 9-18 21-5M20 30l4 4 4-4"/></svg>,
  diamond: <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="m24 3 17 21-17 21L7 24 24 3Z"/><path d="m24 13 9 11-9 11-9-11 9-11Z"/><path d="M3 24h8m26 0h8M24 3v8m0 26v8"/></svg>,
  spark: <svg viewBox="0 0 48 48" fill="currentColor"><path d="M24 3q2 19 21 21-19 2-21 21Q22 26 3 24 22 22 24 3Z"/></svg>,
};
const kinds = ['leaf','bloom','bird','diamond','spark'] as const;
const offset: Record<string, number> = { salam:0, mempelai:2, acara:4, kisah:1, galeri:3, hadiah:0, ucapan:2, penutup:4 };

function Landscape({ chapter }: { chapter?: string }) {
  const scene = chapter ?? 'cover';
  return <div className="minangkala-landscape" data-scene={scene}>
    <svg className="minangkala-ridges" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" fill="none">
      <path d="M0 155 72 62l55 78L205 37l94 114 50-74 51 68v95H0Z" fill="currentColor" opacity=".25"/>
      <path d="M0 191 92 111l63 66 86-79 71 84 88-69v127H0Z" fill="currentColor" opacity=".38"/>
      <path d="M0 208q90-75 180-22t220-28v82H0Z" fill="currentColor" opacity=".52"/>
    </svg>
    <svg className="minangkala-house" viewBox="0 0 400 200" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M30 91Q65 86 92 25q17 43 39 48 26-11 69-68 43 57 69 68 22-5 39-48 27 61 62 66-71 16-170 13T30 91Z" fill="currentColor" fillOpacity=".12" strokeWidth="2.5"/>
      <path d="M52 98h296v68H52ZM68 166v26m65-26v26m134-26v26m65-26v26M48 112h304M48 154h304M40 192h320"/>
      {Array.from({ length: 7 }, (_, i) => <g key={i} transform={'translate(' + (64 + 40*i) + ' 117)'}><rect width="32" height="31"/><path d="m16 2 13 13-13 13L3 15Z"/><path d="M16 2v26M3 15h26"/></g>)}
      <path d="M173 192v-26h54v26m-44-6h34m-34-8h34"/>
    </svg>
    <div className="minangkala-haze" />
    <div className="minangkala-weave" />
  </div>;
}
export function MinangkalaAtmosphere({ chapter }: { chapter?: string } = {}) {
  const items = chapter ? Array.from({ length: 16 }, (_, i) => kinds[(i + (offset[chapter] ?? 0)) % kinds.length]) : Array.from({ length: 24 }, (_, i) => kinds[i % kinds.length]);
  return <div className={chapter ? 'theme-atmosphere theme-atmosphere--section' : 'theme-atmosphere'} data-chapter={chapter} aria-hidden="true">
    <Landscape chapter={chapter} />
    {items.map((kind, i) => <span key={i} className={'theme-atmosphere-item theme-atmosphere-item--' + kind + ' minangkala-position-' + i}>{motifs[kind]}</span>)}
  </div>;
}
