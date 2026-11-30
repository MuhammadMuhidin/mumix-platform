import type {Metadata} from "next";
import Link from "next/link";
import "./globals.css";
export const metadata:Metadata={title:"Mumix Order",description:"Pemesanan digital untuk usaha kuliner.",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="id"><body><header><Link className="brand" href="/">MUMIX <span>Order</span></Link><Link href="/login">Masuk</Link></header><main>{children}</main><footer>MUMIX Order</footer></body></html>;
}
