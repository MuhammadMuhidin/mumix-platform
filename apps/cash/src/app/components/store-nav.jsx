'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useSyncExternalStore} from 'react';

const icons={
 home:'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
 package:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 login:'M14 4h6v16h-6 M3 12h12m-4-4 4 4-4 4',
};
// The active tab reflects the visible landing section, not a stale URL hash.
function subscribe(callback){
 let frame=0;
 const update=()=>{if(!frame)frame=window.requestAnimationFrame(()=>{frame=0;callback();});};
 const events=['scroll','resize','hashchange','popstate','pageshow'];
 for(const event of events)window.addEventListener(event,update,{passive:true});
 const observer=new ResizeObserver(update);
 const landing=document.querySelector('.booking-landing, .order-landing, .landing');
 if(landing)observer.observe(landing);
 const packages=document.getElementById('paket');
 if(packages)observer.observe(packages);
 update();
 return ()=>{
  for(const event of events)window.removeEventListener(event,update);
  observer.disconnect();
  if(frame)window.cancelAnimationFrame(frame);
 };
}
function subscribeInactive(){return ()=>{};}
function snapshot(){
 const packages=document.getElementById('paket');
 if(!packages)return 'home';
 const top=packages.getBoundingClientRect().top;
 const header=document.querySelector('.mumix-unified-header');
 const headerBottom=header?.getBoundingClientRect().bottom??0;
 const activationLine=Math.max(headerBottom+24,Math.min(220,window.innerHeight*.35));
 const scrollable=document.documentElement.scrollHeight>window.innerHeight+2;
 if(!scrollable&&window.location.hash==='#paket')return 'package';
 const atBottom=window.scrollY>0&&window.scrollY+window.innerHeight>=document.documentElement.scrollHeight-2;
 return top<=activationLine||(atBottom&&top<window.innerHeight)?'package':'home';
}
function serverSnapshot(){return 'home';}
function NavIcon({name,active}){
 return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={active?2.8:1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]}/></svg>;
}
export default function StoreNav({accountHref='/login'}){
 const path=usePathname(),section=useSyncExternalStore(path==='/'?subscribe:subscribeInactive,snapshot,serverSnapshot);
 const atPackages=path==='/'&&section==='package',atHome=path==='/'&&!atPackages,atAccount=path==='/login';
 const accountLabel=accountHref==='/login'?'Masuk':'Dashboard';
 return <nav className="mumix-product-nav" aria-label="Navigasi utama">
  {path==='/'?<a href="#beranda" aria-current={atHome?'page':undefined}><NavIcon name="home" active={atHome}/><span>Beranda</span></a>:<Link href="/" prefetch={false}><NavIcon name="home" active={false}/><span>Beranda</span></Link>}
  {path==='/'?<a href="#paket" aria-current={atPackages?'location':undefined}><NavIcon name="package" active={atPackages}/><span>Paket</span></a>:<Link href="/#paket" prefetch={false}><NavIcon name="package" active={false}/><span>Paket</span></Link>}
  <Link href={accountHref} aria-current={atAccount?'page':undefined} prefetch={false}><NavIcon name="login" active={atAccount}/><span>{accountLabel}</span></Link>
 </nav>;
}
