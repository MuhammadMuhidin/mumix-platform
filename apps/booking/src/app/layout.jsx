import "./onboarding.css";
import "./skeleton.css";
import './style.css';
import './brand.css';
import './dashboard.css';
import './landing.css';
import './product-ui.css';
import './public-booking.css';
import './private-status.css';
import "./subscription.css";
import './workspace-v2.css';
import './manual-reservation.css';
import './booking-precision.css';
import SiteHeader from './components/site-header';
import {currentSession} from '../server/page-session.mjs';
export const metadata={title:'MUMIX Reservasi',description:'Reservasi jasa dan fasilitas'};
export default async function Layout({children}){const customer=await currentSession('customer');const admin=customer?null:await currentSession('admin');const accountHref=customer?'/dashboard':admin?'/dashboard?area=admin':'/login';return <html lang="id"><body data-mumix-product="booking"><a className="skip-link" href="#main-content">Lewati ke konten</a><SiteHeader accountHref={accountHref}/><main id="main-content" tabIndex={-1}>{children}</main><footer className="mumix-work-footer">Powered by MUMIX</footer></body></html>;}
