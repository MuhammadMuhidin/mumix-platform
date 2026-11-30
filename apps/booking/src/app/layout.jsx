import './style.css';
import Link from 'next/link';
export const metadata={title:'MUMIX Booking',description:'Reservasi jasa dan fasilitas'};
export default function Layout({children}){return <html lang="id"><body><header><Link href="/">MUMIX Booking</Link></header><main>{children}</main><footer>Powered by MUMIX</footer></body></html>;}
