import type {Metadata} from "next";
import Link from "next/link";
import {Icon} from "./components/icons";
import "./globals.css";
export const metadata:Metadata={title:{default:"Mumix Order",template:"%s | Mumix Order"},description:"Pemesanan digital untuk usaha kuliner.",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="id"><body><a className="skip-link" href="#main-content">Lewati ke konten</a><header><div className="header-inner"><Link className="brand" href="/"><span className="brand-mark"><Icon name="qr" size={22}/></span><span>MUMIX <b>Order</b></span></Link><Link className="header-login" href="/login">Masuk <Icon name="arrow" size={16}/></Link></div></header><main id="main-content">{children}</main><footer><span>Powered by <strong>MUMIX</strong></span><span>Order</span></footer></body></html>;
}
