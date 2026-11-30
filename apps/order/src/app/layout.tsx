import type {Metadata} from "next";
import SiteHeader from "./components/site-header";
import "./globals.css";
import "./brand.css";
import "./product-ui.css";
export const metadata:Metadata={title:{default:"Mumix Order",template:"%s | Mumix Order"},description:"Pemesanan digital untuk usaha kuliner.",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="id"><body><a className="skip-link" href="#main-content">Lewati ke konten</a><SiteHeader/><main id="main-content">{children}</main><footer className="mumix-work-footer"><span>Powered by <strong>MUMIX</strong></span><span>Order</span></footer></body></html>;
}
