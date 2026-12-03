import type { ReactNode } from 'react';

type Ornament = 'roof' | 'carving' | 'songket' | 'medal' | 'hills' | 'manuscript' | 'pillar';
function Art({ kind }: { kind: Ornament }) {
  const gold = '#c9a35e';
  if (kind === 'roof') return <svg viewBox="0 0 440 150" fill="none" aria-hidden="true"><path d="M8 108Q48 96 62 13Q95 85 137 89Q188 65 220 5Q252 65 303 89Q345 85 378 13Q392 96 432 108Q220 144 8 108Z" fill="#351019" stroke={gold} strokeWidth="2"/><path d="M24 108Q220 130 416 108M42 112Q220 140 398 112M62 18Q110 120 220 10Q330 120 378 18" stroke={gold}/><path d="M45 126H395V146H45Z" fill="#221612" stroke={gold}/>{Array.from({length:12},(_,i)=><path key={i} d={`M${55+i*29} 129l10 7-10 7-10-7Z`} stroke={gold}/>)}</svg>;
  if (kind === 'carving') return <svg viewBox="0 0 100 220" fill="none" stroke="currentColor" aria-hidden="true"><path d="M50 0v220M46 12Q10 25 20 56T46 80Q84 56 67 37T44 49M54 90Q91 112 75 144T53 154Q17 133 29 114T54 125M45 164Q8 183 25 208M55 166Q90 183 75 208" strokeWidth="2"/>{Array.from({length:9},(_,i)=><path key={i} d={`M50 ${12+i*23}q-28 -17 -34 1 14 13 34 0 28 -17 34 1-14 13-34 0Z`} strokeWidth=".8"/>)}</svg>;
  if (kind === 'songket') return <svg viewBox="0 0 360 46" fill="none" stroke="currentColor" aria-hidden="true"><path d="M0 3h360M0 43h360M0 7h360M0 39h360"/>{Array.from({length:12},(_,i)=><g key={i} transform={`translate(${15+i*30} 23)`}><path d="M0-13 12 0 0 13-12 0ZM0-7 6 0 0 7-6 0Z"/><path d="M-15-12l6 6m18 12 6 6m-30 0 6-6m18-12 6-6"/></g>)}</svg>;
  if (kind === 'medal') return <svg viewBox="0 0 120 120" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="60" cy="60" r="55"/><circle cx="60" cy="60" r="49" strokeDasharray="2 3"/>{Array.from({length:12},(_,i)=><path key={i} transform={`translate(60 60) rotate(${i*30})`} d="M0-9Q-18-27 0-45Q18-27 0-9Z"/>) }<path d="m60 45 15 15-15 15-15-15Z" fill="#c9a35e"/></svg>;
  if (kind === 'hills') return <svg viewBox="0 0 400 130" aria-hidden="true"><circle cx="300" cy="38" r="28" fill="#b58b50" opacity=".55"/><path d="M0 100 80 28 140 83 210 18 300 87 400 40V130H0Z" fill="#26382e"/><path d="M0 115 110 66 180 109 270 60 400 100V130H0Z" fill="#18271f"/></svg>;
  if (kind === 'manuscript') return <svg viewBox="0 0 360 70" fill="none" stroke="currentColor" aria-hidden="true"><path d="M4 60V12H140Q180 12 180 35Q180 12 220 12H356V60M12 52V20H140Q166 20 180 44Q194 20 220 20H348V52M180 44v20"/><path d="M22 30h110m-110 8h100m106-8h110m-100 8h100"/></svg>;
  return <svg viewBox="0 0 70 240" fill="none" stroke="currentColor" aria-hidden="true"><path d="M4 4h62v12H4ZM9 224h52v12H9ZM15 18h40v204H15Z"/>{Array.from({length:7},(_,i)=><path key={i} d={`M35 ${24+i*27}l15 12-15 12-15-12Z`}/>)}</svg>;
}
const scenes: Record<string, [Ornament,Ornament,Ornament]> = {cover:['roof','pillar','songket'],salam:['carving','carving','songket'],doa:['manuscript','carving','songket'],mempelai:['roof','pillar','medal'],acara:['roof','pillar','songket'],kisah:['manuscript','carving','medal'],galeri:['songket','carving','songket'],hadiah:['medal','songket','songket'],ucapan:['carving','pillar','songket'],penutup:['roof','hills','songket']};
function Piece({kind,position,order}:{kind:Ornament;position:string;order:number}){return <div className={'royal-object royal-object--'+position} data-royal-art-order={order}><div className={'royal-drift royal-drift--'+kind}><Art kind={kind}/></div></div>}
export function RoyalAtmosphere({chapter='cover'}:{chapter?:string}){
 const [top,side,bottom]=scenes[chapter] ?? scenes.salam;
 const sides: ReactNode = <><Piece kind={side} position="left" order={1}/><Piece kind={side} position="right" order={2}/></>;
 return <div className="royal-atmosphere" data-chapter={chapter} aria-hidden="true">
   {chapter==='cover' && <><div className="royal-gate royal-gate--left"><Art kind="carving"/></div><div className="royal-gate royal-gate--right"><Art kind="carving"/></div></>}
   <Piece kind={top} position="top" order={0}/>{sides}<Piece kind={bottom} position="bottom" order={3}/>
 </div>;
}
