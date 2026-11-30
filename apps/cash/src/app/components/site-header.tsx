"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import StoreNav from "./store-nav";
export default function SiteHeader({accountHref}:{accountHref:string}){
 const path=usePathname();
 return <header className="site-header mumix-unified-header" data-product="cash"><div className="mumix-brand-inner">
 <Link href="/" className="mumix-unified-brand" prefetch={false}><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v13H3zM3 10h18M15 14h6M17 14h.01"/></svg></span><span className="mumix-unified-word">MUMIX <b>Cash</b></span></Link>
 {(path==="/"||path==="/login")&&<StoreNav accountHref={accountHref}/>}
 </div></header>;
}
