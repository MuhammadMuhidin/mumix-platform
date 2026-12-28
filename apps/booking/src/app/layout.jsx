import "./onboarding.css";
import "./skeleton.css";
import './style.css';
import './brand.css';
import './dashboard.css';
import './landing.css';
import './product-ui.css';
import './public-booking.css';
import './private-status.css';
import "./subscription.css";
import './workspace-v2.css';
import './manual-reservation.css';
import './booking-precision.css';
import SiteHeader from './components/site-header';
import {currentSession} from '../server/page-session.mjs';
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
export default async function Layout({children}){const customer=await currentSession('customer');const admin=customer?null:await currentSession('admin');const accountHref=customer?'/dashboard':admin?'/dashboard?area=admin':'/login';return <html lang="id"><body data-mumix-product="booking"><a className="skip-link" href="#main-content">Lewati ke konten</a><SiteHeader accountHref={accountHref}/><main id="main-content" tabIndex={-1}>{children}</main><footer className="mumix-work-footer">Powered by MUMIX</footer></body></html>;}
