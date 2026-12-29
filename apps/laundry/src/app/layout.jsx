import ProductHeader from './components/product-header.jsx';
import './style.css';
import './brand.css';
import './dashboard.css';
import './skeleton.css';
import './onboarding.css';
import './subscription.css';
import StoreNav from './components/store-nav';
import {cookies} from 'next/headers';
import {identity,sessionCookies} from '../server/auth.mjs';
import {site} from '../seo/site.mjs';
export const metadata={
 metadataBase:new URL(site.baseUrl),
 title:{default:site.title,template:`%s | ${site.name}`},
 description:site.description,
 applicationName:site.name,
 manifest:'/manifest.webmanifest',
icons:{icon:[{url:'/favicon.ico',sizes:'any'},{url:'/icons/icon-48.png',type:'image/png',sizes:'48x48'},{url:'/icons/icon-192.png',type:'image/png',sizes:'192x192'},{url:'/icons/icon-512.png',type:'image/png',sizes:'512x512'}],apple:[{url:'/apple-touch-icon.png',sizes:'180x180'}]},
 openGraph:{type:'website',locale:'id_ID',siteName:site.name,url:site.baseUrl,title:site.title,description:site.description},
};
export default async function Layout({children}){const jar=await cookies();const customer=jar.get(sessionCookies.customer)?.value,admin=jar.get(sessionCookies.admin)?.value;const actor=customer?await identity(customer,'customer'):null;const platform=!actor&&admin?await identity(admin,'admin'):null;const href=actor?'/dashboard':platform?'/dashboard?area=admin':'/login';return <html lang="id"><body data-mumix-product="laundry"><a className="skip-link" href="#main-content">Lewati ke konten</a><ProductHeader product="laundry"><StoreNav accountHref={href}/></ProductHeader><main id="main-content" tabIndex={-1}>{children}</main></body></html>;}
