import Link from 'next/link';
import Onboarding from "../components/onboarding";
import {bookingOnboarding} from "../../server/onboarding.mjs";
import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import BookingWorkspace,{bookingWorkspaceContext} from './workspace';
import Admin from './admin';
import Owner from './owner';
import Operator from './operator';
import Reports from './reports';
import CustomerSubscription from './customer-subscription';
import {onTrial} from '../../server/signup.mjs';
import {formatSubscriptionDate} from '../../domain/subscription-preview.mjs';
export const dynamic='force-dynamic';
export default async function Dashboard({searchParams}){
 const {bagian,area:requestedArea}=await searchParams;
 const area=requestedArea==='admin'?'admin':'customer';
 const suffix=area==='admin'?'?area=admin':'';
 const a=await currentSession(area);if(!a)redirect('/login'+suffix);if(a.must_change_password)redirect('/dashboard/change-password'+suffix);
 const {links}=bookingWorkspaceContext(a);
 const panel=a.role==="owner"&&bagian==="langganan-saya"?bagian:links.some(([id])=>id===bagian)?bagian:links[0][0];
 const setup=panel==="operasional"&&a.role==="owner"?await bookingOnboarding(a):null;
 const label=panel==="langganan-saya"?"Langganan saya":links.find(([id])=>id===panel)[1];
 const trial=a.role==='owner'&&await onTrial(a.tenant_id);
 return <BookingWorkspace actor={a} current={panel}><div className="mumix-work-content" data-booking-panel={panel}><div className="page-heading"><h1>{label}</h1></div>{a.role==="owner"&&panel!=="langganan-saya"&&(trial||!a.expires_at||+new Date(a.expires_at)<=a.asOf||a.suspension!=="none")&&<section className="booking-work-panel"><p>{a.suspension==="limited"?"Akses dibatasi.":!a.expires_at?"Langganan menunggu aktivasi.":trial?+new Date(a.expires_at)>a.asOf?"Uji coba gratis berlaku hingga "+formatSubscriptionDate(a.expires_at)+".":"Masa uji coba berakhir.":"Langganan kedaluwarsa."}</p><Link href="/dashboard?bagian=langganan-saya">Lihat langganan</Link></section>}<div className="mumix-work-group" key={panel}>{a.role==='admin'?<Admin panel={panel}/>:panel==='langganan-saya'?<CustomerSubscription actor={a}/>:panel==='operasional'?<Operator/>:panel==='laporan'?<Reports owner={a.role==='owner'}/>:a.role==='owner'?<Owner panel={panel}/>:null}</div>{setup&&<Onboarding collapsible title="Siapkan layanan reservasi Anda" steps={setup}/>}</div></BookingWorkspace>;
}
