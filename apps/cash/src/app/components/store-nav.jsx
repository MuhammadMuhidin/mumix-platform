'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useSyncExternalStore} from 'react';

const icons={
 home:'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
 package:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 login:'M14 4h6v16h-6 M3 12h12m-4-4 4 4-4 4',
};
function subscribe(callback){
 window.addEventListener('hashchange',callback);
 window.addEventListener('popstate',callback);
 return ()=>{window.removeEventListener('hashchange',callback);window.removeEventListener('popstate',callback);};
}
function snapshot(){return window.location.hash;}
function serverSnapshot(){return '';}
function NavIcon({name,active}){
 return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={active?2.8:1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]}/></svg>;
}
export default function StoreNav({accountHref='/login'}){
 const path=usePathname(),hash=useSyncExternalStore(subscribe,snapshot,serverSnapshot);
 const atPackages=path==='/'&&hash==='#paket',atHome=path==='/'&&!atPackages,atAccount=path==='/login';
 const accountLabel=accountHref==='/login'?'Masuk':'Dashboard';
 return <nav className="mumix-product-nav" aria-label="Navigasi utama">
  {path==='/'?<a href="/" aria-current={atHome?'page':undefined}><NavIcon name="home" active={atHome}/><span>Beranda</span></a>:<Link href="/" prefetch={false}><NavIcon name="home" active={false}/><span>Beranda</span></Link>}
  {path==='/'?<a href="#paket" aria-current={atPackages?'location':undefined}><NavIcon name="package" active={atPackages}/><span>Paket</span></a>:<Link href="/#paket" prefetch={false}><NavIcon name="package" active={false}/><span>Paket</span></Link>}
  <Link href={accountHref} aria-current={atAccount?'page':undefined} prefetch={false}><NavIcon name="login" active={atAccount}/><span>{accountLabel}</span></Link>
 </nav>;
}
