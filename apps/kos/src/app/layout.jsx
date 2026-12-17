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
export const metadata={title:'MUMIX Kos',description:'Kelola kamar, penghuni, tagihan dan pembayaran sewa.'};
export default async function Layout({children}){const jar=await cookies();const customer=jar.get(sessionCookies.customer)?.value,admin=jar.get(sessionCookies.admin)?.value;const actor=customer?await identity(customer,'customer'):null;const platform=!actor&&admin?await identity(admin,'admin'):null;const href=actor?'/dashboard':platform?'/dashboard?area=admin':'/login';return <html lang="id"><body data-mumix-product="kos"><header className="mumix-unified-header" data-product="kos"><div className="mumix-brand-inner"><Link className="mumix-unified-brand" href="/"><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 12 3l9 8v10H3zM9 21v-7h6v7"/></svg></span><span className="mumix-unified-word">MUMIX <b>Kos</b></span></Link><StoreNav accountHref={href}/></div></header><main>{children}</main><EcosystemFooter/></body></html>;}
