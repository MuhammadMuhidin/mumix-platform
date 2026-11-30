'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
export default function StoreNav({signedIn=false}){
 const path=usePathname();
 const items=[['Beranda','/','M3 10l9-7 9 7v10H3z M9 20v-7h6v7'],['Paket','/#paket','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],[signedIn?'Dashboard':'Masuk',signedIn?'/dashboard':'/login','M14 4h6v16h-6 M3 12h12m-4-4 4 4-4 4']];
 return <nav className="mumix-product-nav" aria-label="Navigasi utama">{items.map(([label,href,d])=><Link key={href} href={href} aria-current={path===href?'page':undefined}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg><span>{label}</span></Link>)}</nav>;
}
