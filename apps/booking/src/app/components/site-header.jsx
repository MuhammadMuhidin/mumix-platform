'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import StoreNav from './store-nav';
export default function SiteHeader({accountHref}){
 const path=usePathname(),store=path==='/'||path==='/login',workspace=path==='/admin'||path==='/dashboard'||path==='/preview';
 const brand=<><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v16H4zM8 3v4M16 3v4M4 10h16m-12 5 3 3 5-5"/></svg></span><span className="mumix-unified-word">MUMIX <b>Booking</b></span></>;
 return <header className="mumix-unified-header" data-product="booking"><div className="mumix-brand-inner">{store||workspace?<Link href="/" className="mumix-unified-brand">{brand}</Link>:<span className="mumix-unified-brand">{brand}</span>}{store?<StoreNav accountHref={accountHref}/>:workspace?<span>Ruang kerja</span>:null}</div></header>;
}
