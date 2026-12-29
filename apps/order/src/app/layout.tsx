import "./onboarding.css";
import "./skeleton.css";
import type {Metadata} from "next";
import SiteHeader from "./components/site-header";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import "./globals.css";
import "./brand.css";
import './dashboard.css';
import "./subscription.css";
import "./receipt.css";
import {site} from "../seo/site.mjs";
export const metadata:Metadata={
 metadataBase:new URL(site.baseUrl),
 title:{default:site.title,template:`%s | ${site.name}`},
 description:site.description,
 applicationName:site.name,
 manifest:"/manifest.webmanifest",
 icons:{icon:[{url:"/favicon.ico",sizes:"any"},{url:"/icons/icon-48.png",type:"image/png",sizes:"48x48"},{url:"/icons/icon-192.png",type:"image/png",sizes:"192x192"},{url:"/icons/icon-512.png",type:"image/png",sizes:"512x512"}],apple:[{url:"/apple-touch-icon.png",sizes:"180x180"}]},
 openGraph:{type:"website",locale:"id_ID",siteName:site.name,url:site.baseUrl,title:site.title,description:site.description},
};
export default async function RootLayout({children}:{children:React.ReactNode}){
 const customerToken=await sessionToken("customer");
 const customer=customerToken?await identity(customerToken):null;
 const adminToken=customer&&customer.role!=="ADMIN"?undefined:await sessionToken("admin");
 const admin=adminToken?await identity(adminToken):null;
 const actor=customer&&customer.role!=="ADMIN"?customer:admin?.role==="ADMIN"?admin:null;
 return <html lang="id"><body data-mumix-product="order"><a className="skip-link" href="#main-content">Lewati ke konten</a><SiteHeader accountHref={actor?destination(actor):"/login"}/><main id="main-content" tabIndex={-1}>{children}</main><footer className="mumix-work-footer"><span>Powered by <strong>MUMIX</strong></span><span>Resto</span></footer></body></html>;
}
