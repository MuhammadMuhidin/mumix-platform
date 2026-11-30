import './style.css';
import './brand.css';
import './landing.css';
import Link from 'next/link';
export const metadata={title:'MUMIX Booking',description:'Reservasi jasa dan fasilitas'};
export default function Layout({children}){return <html lang="id"><body><header className="mumix-unified-header" data-product="booking"><div className="mumix-brand-inner"><Link href="/" className="mumix-unified-brand"><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v16H4zM8 3v4M16 3v4M4 10h16m-12 5 3 3 5-5"/></svg></span><span className="mumix-unified-word">MUMIX <b>Booking</b></span></Link></div></header><main>{children}</main><footer>Powered by MUMIX</footer></body></html>;}
