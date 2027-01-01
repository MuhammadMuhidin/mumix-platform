'use client';
import {usePathname} from 'next/navigation';
import ProductHeader from "./product-header";
import StoreNav from './store-nav';
export default function SiteHeader({accountHref}){
 const path=usePathname(),store=path==='/'||path==='/login'||path==='/register',workspace=path==='/dashboard'||path==='/preview';
  return (
    <ProductHeader product="booking" homeLink={store || workspace}>
      {store ? <StoreNav accountHref={accountHref}/> : workspace ? <span>Ruang kerja</span> : null}
    </ProductHeader>
  );
}
