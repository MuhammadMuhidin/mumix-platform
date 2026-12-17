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
export const metadata={title:'MUMIX Laundry',description:'Kelola penerimaan cucian, pengerjaan dan pengambilan.'};
export default async function Layout({children}){const jar=await cookies();const customer=jar.get(sessionCookies.customer)?.value,admin=jar.get(sessionCookies.admin)?.value;const actor=customer?await identity(customer,'customer'):null;const platform=!actor&&admin?await identity(admin,'admin'):null;const href=actor?'/dashboard':platform?'/dashboard?area=admin':'/login';return <html lang="id"><body data-mumix-product="laundry"><header className="mumix-unified-header" data-product="laundry"><div className="mumix-brand-inner"><Link className="mumix-unified-brand" href="/"><span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H5zM5 8h14M8 5.5h.01M11 5.5h.01M12 10a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9"/></svg></span><span className="mumix-unified-word">MUMIX <b>Laundry</b></span></Link><StoreNav accountHref={href}/></div></header><main>{children}</main><EcosystemFooter/></body></html>;}
