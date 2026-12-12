import "./onboarding.css";
import "./skeleton.css";
import type {Metadata} from "next";
import SiteHeader from "./components/site-header";
import {identity} from "@/modules/auth/guards";
import {sessionToken,destination} from "@/shared/page-auth";
import "./globals.css";
import "./brand.css";
import './dashboard.css';
import "./product-ui.css";
import "./subscription.css";
import "./receipt.css";
export const metadata:Metadata={title:{default:"Mumix Order",template:"%s | Mumix Order"},description:"Pemesanan digital untuk usaha kuliner.",robots:{index:false,follow:false}};
export default async function RootLayout({children}:{children:React.ReactNode}){
 const customerToken=await sessionToken("customer");
 const customer=customerToken?await identity(customerToken):null;
 const adminToken=customer&&customer.role!=="ADMIN"?undefined:await sessionToken("admin");
 const admin=adminToken?await identity(adminToken):null;
 const actor=customer&&customer.role!=="ADMIN"?customer:admin?.role==="ADMIN"?admin:null;
 return <html lang="id"><body data-mumix-product="order"><a className="skip-link" href="#main-content">Lewati ke konten</a><SiteHeader accountHref={actor?destination(actor):"/login"}/><main id="main-content">{children}</main><footer className="mumix-work-footer"><span>Powered by <strong>MUMIX</strong></span><span>Order</span></footer></body></html>;
}
