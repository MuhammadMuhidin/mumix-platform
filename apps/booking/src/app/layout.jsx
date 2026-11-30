import './style.css';
export const metadata={title:'MUMIX Booking',description:'Reservasi jasa dan fasilitas'};
export default function Layout({children}){return <html lang="id"><body><header><a href="/">MUMIX Booking</a></header><main>{children}</main><footer>Powered by MUMIX</footer></body></html>;}
