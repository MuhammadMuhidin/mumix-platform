"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import ProductHeader from "./product-header";
import StoreNav from "./store-nav";
export default function SiteHeader({accountHref}:{accountHref:string}){
 const path=usePathname(),workspace=path==="/admin"||path.startsWith("/admin/")||path==="/dashboard"||path.startsWith("/dashboard/"),guest=path.startsWith("/receipt/")||/^\/[^/]+\/t\//.test(path);
  return (
    <ProductHeader product="order" homeLink={!guest}>
      {guest ? <span className="small">Menu & pesanan</span> : workspace ? <span className="small">Ruang kerja</span> : path === "/" || path === "/login" ? <StoreNav accountHref={accountHref}/> : <Link className="mumix-unified-action" href="/login">Masuk</Link>}
    </ProductHeader>
  );
}
