"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {Icon} from "./icons";
export default function SiteHeader(){
 const path=usePathname(),workspace=path==="/admin"||path.startsWith("/admin/")||path==="/dashboard"||path.startsWith("/dashboard/"),guest=path.startsWith("/receipt/")||/^\/[^/]+\/t\//.test(path);
 return <header><div className="header-inner">{guest?<span className="brand"><span className="brand-mark"><Icon name="qr" size={22}/></span><span>MUMIX <b>Order</b></span></span>:<Link className="brand" href="/"><span className="brand-mark"><Icon name="qr" size={22}/></span><span>MUMIX <b>Order</b></span></Link>}{guest?<span className="small">Menu & pesanan</span>:workspace?<span className="small">Ruang kerja</span>:path==="/login"?<Link className="header-login" href="/">Beranda</Link>:<Link className="header-login" href="/login">Masuk <Icon name="arrow" size={16}/></Link>}</div></header>;
}
