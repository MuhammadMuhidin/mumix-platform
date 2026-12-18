"use client";
import {usePathname} from "next/navigation";
import ProductHeader from "./product-header";
import StoreNav from "./store-nav";
export default function SiteHeader({accountHref}:{accountHref:string}){
 const path=usePathname();
  return (
    <ProductHeader product="cash" className="site-header">
      {(path === "/" || path === "/login") && <StoreNav accountHref={accountHref}/>}
    </ProductHeader>
  );
}
