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
import {currentSession,resolveDestination} from '../server/page-session.mjs';
export const metadata={title:'MUMIX Booking',description:'Reservasi jasa dan fasilitas'};
export default async function Layout({children}){const actor=await currentSession();return <html lang="id"><body data-mumix-product="booking"><SiteHeader accountHref={resolveDestination(actor)}/><main>{children}</main><footer className="mumix-work-footer">Powered by MUMIX</footer></body></html>;}
