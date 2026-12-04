/** All stem junctions and leaf bases are expressed in the same SVG coordinates.
 * Nested animation groups pivot at the attachment point, not the bounding box. */
const branches = [
  { x: 119, y: 150, angle: -72, length: .95 },
  { x: 102, y: 126, angle: -69, length: 1 },
  { x: 91, y: 104, angle: 44, length: .84 },
  { x: 78, y: 82, angle: -60, length: .83 },
  { x: 69, y: 60, angle: 37, length: .75 },
  { x: 60, y: 38, angle: -35, length: .65 },
] as const;
function Leaf({ x, y, angle, length, index }: { x:number; y:number; angle:number; length:number; index:number }) {
  return <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${length})`}><g className={'garden-leaf garden-phase-' + index}>
    <path d="M0 0C-18-12-23-40 0-54 23-40 18-12 0 0Z" fill={index % 2 ? '#789267' : '#42694b'} stroke="#355c40" strokeWidth=".6"/>
    <path d="M0 0V-48M0-15l-9-10M0-24l9-10M0-33l-7-8" stroke="#cfdbb8" strokeWidth=".8" fill="none"/>
  </g></g>;
}
function Blossom({ x, y, size, index }: { x:number; y:number; size:number; index:number }) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}><g className={'garden-blossom garden-phase-' + index}>
    {Array.from({length:6}, (_, i) => <path key={i} transform={`rotate(${i*60})`} d="M0 3C-13-1-17-18-7-25Q0-31 7-25C17-18 13-1 0 3Z" fill="#fffdf2" stroke="#d9cda8" strokeWidth=".8"/>)}
    <circle r="5.5" fill="#bc9f58"/><circle r="2.4" fill="#f1dfa1"/>
  </g></g>;
}
export function GardenSprig({ className = '', edge = false }: {className?:string;edge?:boolean}) {
  return <svg className={className} viewBox="-6 -6 156 196" width="144" height="184" fill="none" aria-hidden="true" focusable="false">
    <g stroke="#617a50" strokeWidth="2" strokeLinecap="round">
      <path data-garden-stem="main" d="M132 174L119 150L102 126L91 104L78 82L69 60L60 38L54 23"/>
      {edge && <path d="M150 190L132 174"/>}
      <path d="M102 126L70 120L46 99M91 104L116 84L122 64M78 82L47 74L24 52M119 150L86 151L65 139"/>
    </g>
    {branches.map((leaf,index)=><Leaf key={index} {...leaf} index={index}/>)}
    <Leaf x={70} y={120} angle={-105} length={.65} index={2}/>
    <Leaf x={116} y={84} angle={67} length={.53} index={3}/>
    <Leaf x={47} y={74} angle={-90} length={.57} index={4}/>
    <Blossom x={46} y={99} size={.76} index={0}/>
    <Blossom x={122} y={64} size={.59} index={1}/>
    <Blossom x={24} y={52} size={.63} index={2}/>
    <Blossom x={65} y={139} size={.8} index={3}/>
    <Blossom x={54} y={23} size={.66} index={4}/>
  </svg>;
}
export function GardenDivider() {
  return <svg viewBox="0 0 144 34" fill="none" aria-hidden="true" focusable="false">
    <path d="M5 18L27 13L46 13L66 18M139 18L117 13L98 13L78 18" stroke="#789267" strokeWidth="1.3"/>
    <Leaf x={27} y={13} angle={-52} length={.27} index={0}/>
    <Leaf x={46} y={13} angle={45} length={.27} index={1}/>
    <Leaf x={117} y={13} angle={52} length={.27} index={2}/>
    <Leaf x={98} y={13} angle={-45} length={.27} index={3}/>
    <Blossom x={72} y={17} size={.43} index={4}/>
  </svg>;
}

export function GardenGate() {
  return <div className="garden-gate" aria-hidden="true"><svg viewBox="0 0 360 210" fill="none" focusable="false">
    <g stroke="#b99b62" strokeWidth="2"><path d="M44 194V120C44 46 100 24 180 24S316 46 316 120v74"/><path d="M55 194v-74c0-65 52-85 125-85s125 20 125 85v74"/><path d="M35 194h29m232 0h29M35 120h29m232 0h29"/></g>
    <g transform="translate(129 10) scale(-.64 1)"><GardenSprig/></g>
    <g transform="translate(231 10) scale(.64 1)"><GardenSprig/></g>
    <path d="M180 24v18" stroke="#b99b62" strokeWidth="1.5"/>
    <g transform="translate(180 42)"><g className="garden-lantern"><path d="M-9 8 0 0 9 8 7 26H-7Z" fill="#f2dfa9" stroke="#9e824c"/><path d="M0 8v18M-9 8H9M-7 26H7" stroke="#9e824c"/><circle cy="17" r="3" fill="#fff7d0"/></g></g>
    <Blossom x={180} y={24} size={.6} index={0}/>
  </svg></div>;
}
export function GardenGift() {
  return <div className="garden-gift-art" aria-hidden="true"><svg viewBox="0 0 230 140" fill="none" focusable="false">
    <g stroke="#b99b62" strokeWidth="1.3"><rect x="70" y="49" width="90" height="79" rx="4" fill="#f5efd9"/><rect x="64" y="44" width="102" height="16" rx="3" fill="#e6dec1"/><path d="M108 44h14v84h-14Z" fill="#8fa77c"/><g className="garden-gift-ribbon"><path d="M115 44Q77 37 90 20q15-12 25 24 10-36 25-24 13 17-25 24Z" fill="#bac69b"/></g></g>
    <g transform="translate(18 47) scale(.42 .45)"><GardenSprig/></g>
    <g transform="translate(212 47) scale(-.42 .45)"><GardenSprig/></g>
  </svg></div>;
}

/** A distinct small crown per chapter, in a shared botanical visual language.
 * Each leaf and blossom is rooted on a continuous garland. */
export function GardenChapterCrown({chapter}:{chapter:string}) {
  const profiles: Record<string, readonly [number,number,number]> = {
    salam:[12,1,0], doa:[17,2,1], mempelai:[8,3,2], acara:[4,2,3],
    galeri:[15,3,4], kisah:[22,1,5], hadiah:[10,2,6], ucapan:[18,2,7], penutup:[6,3,8],
  };
  const [height, blooms, variation] = profiles[chapter] ?? profiles.salam;
  return <svg viewBox="0 -14 200 70" fill="none" aria-hidden="true" focusable="false" data-garden-crown={chapter}>
    <g stroke="#789267" strokeWidth="1.4" strokeLinecap="round">
      <path d={`M10 43L40 ${height+12}L70 ${height}L100 30L130 ${height}L160 ${height+12}L190 43`}/>
    </g>
    <Leaf x={40} y={height+12} angle={-56} length={.38} index={variation%6}/>
    <Leaf x={70} y={height} angle={-76} length={.28} index={1}/>
    <Leaf x={130} y={height} angle={76} length={.28} index={3}/>
    <Leaf x={160} y={height+12} angle={56} length={.38} index={4}/>
    <Blossom x={100} y={30} size={.65} index={2}/>
    {blooms>=2 && <Blossom x={70} y={height} size={.38} index={0}/>}
    {blooms>=2 && <Blossom x={130} y={height} size={.38} index={4}/>}
    {blooms>=3 && <Blossom x={40} y={height+12} size={.3} index={1}/>}
    {blooms>=3 && <Blossom x={160} y={height+12} size={.3} index={3}/>}
  </svg>;
}
