import Link from 'next/link';
export default function BookingWorkspaceNav({links,current}){
 return <nav aria-label="Menu utama">{links.map(([id,label])=><Link key={id} href={'/dashboard?bagian='+id} aria-current={current===id?'page':undefined}>{label}</Link>)}</nav>;
}
