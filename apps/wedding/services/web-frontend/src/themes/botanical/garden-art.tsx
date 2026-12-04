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
export function GardenSprig({ className = '' }: {className?:string}) {
  return <svg className={className} viewBox="0 0 144 184" fill="none" aria-hidden="true" focusable="false">
    <g stroke="#617a50" strokeWidth="2" strokeLinecap="round">
      <path data-garden-stem="main" d="M132 174L119 150L102 126L91 104L78 82L69 60L60 38L54 23"/>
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
    <path d="M5 18Q34 7 66 18M139 18Q110 7 78 18" stroke="#789267" strokeWidth="1.3"/>
    <Leaf x={27} y={13} angle={-52} length={.27} index={0}/>
    <Leaf x={46} y={13} angle={45} length={.27} index={1}/>
    <Leaf x={117} y={13} angle={52} length={.27} index={2}/>
    <Leaf x={98} y={13} angle={-45} length={.27} index={3}/>
    <Blossom x={72} y={17} size={.43} index={4}/>
  </svg>;
}
