"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {Icon} from "./icons";
export default function SiteHeader(){
 const path=usePathname(),workspace=path==="/admin"||path.startsWith("/admin/")||path==="/dashboard"||path.startsWith("/dashboard/"),guest=path.startsWith("/receipt/")||/^\/[^/]+\/t\//.test(path);
 return <header className="mumix-unified-header" data-product="order"><div className="mumix-brand-inner">{guest?<span className="mumix-unified-brand"><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7M17 17v4"/></svg></span><span className="mumix-unified-word">MUMIX <b>Order</b></span></span>:<Link className="mumix-unified-brand" href="/"><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7M17 17v4"/></svg></span><span className="mumix-unified-word">MUMIX <b>Order</b></span></Link>}{guest?<span className="small">Menu & pesanan</span>:workspace?<span className="small">Ruang kerja</span>:path==="/login"?<Link className="mumix-unified-action" href="/">Beranda</Link>:<Link className="mumix-unified-action" href="/login">Masuk <Icon name="arrow" size={16}/></Link>}</div></header>;
}
