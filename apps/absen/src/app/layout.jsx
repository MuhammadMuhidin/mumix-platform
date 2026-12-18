import Link from 'next/link';
import './style.css';
import './brand.css';
import './dashboard.css';
import './skeleton.css';
import './onboarding.css';
import './subscription.css';
import EcosystemFooter from './components/ecosystem-footer.jsx';
import StoreNav from './components/store-nav';
import {cookies} from 'next/headers';
import {identity,sessionCookies} from '../server/auth.mjs';
export const metadata={title:'MUMIX Absen',description:'Kelola jadwal kerja, kehadiran dan persetujuan izin.'};
export default async function Layout({children}){const jar=await cookies();const customer=jar.get(sessionCookies.customer)?.value,admin=jar.get(sessionCookies.admin)?.value;const actor=customer?await identity(customer,'customer'):null;const platform=!actor&&admin?await identity(admin,'admin'):null;const href=actor?'/dashboard':platform?'/dashboard?area=admin':'/login';return <html lang="id"><body data-mumix-product="absen"><header className="mumix-unified-header" data-product="absen"><div className="mumix-brand-inner"><Link className="mumix-unified-brand" href="/"><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v17H5zM9 3v3M15 3v3M5 8h14M8 14l3 3 5-6"/></svg></span><span className="mumix-unified-word">MUMIX <b>Absen</b></span></Link><StoreNav accountHref={href}/></div></header><main>{children}</main><EcosystemFooter/></body></html>;}
