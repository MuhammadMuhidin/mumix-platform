import ProductHeader from './components/product-header.jsx';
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
export default async function Layout({children}){const jar=await cookies();const customer=jar.get(sessionCookies.customer)?.value,admin=jar.get(sessionCookies.admin)?.value;const actor=customer?await identity(customer,'customer'):null;const platform=!actor&&admin?await identity(admin,'admin'):null;const href=actor?'/dashboard':platform?'/dashboard?area=admin':'/login';return <html lang="id"><body data-mumix-product="laundry"><a className="skip-link" href="#main-content">Lewati ke konten</a><ProductHeader product="laundry"><StoreNav accountHref={href}/></ProductHeader><main id="main-content" tabIndex={-1}>{children}</main><EcosystemFooter/></body></html>;}
