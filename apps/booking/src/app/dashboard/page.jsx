import Onboarding from "../components/onboarding";
import {bookingOnboarding} from "../../server/onboarding.mjs";
import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import BookingWorkspace,{bookingWorkspaceContext} from './workspace';
import Admin from './admin';
import Owner from './owner';
import Operator from './operator';
import Reports from './reports';
export const dynamic='force-dynamic';
export default async function Dashboard({searchParams}){
 const a=await currentSession();if(!a)redirect('/login');if(a.must_change_password)redirect('/dashboard/change-password');
 const {role,links}=bookingWorkspaceContext(a);
 const {bagian}=await searchParams;
 const panel=links.some(([id])=>id===bagian)?bagian:links[0][0];
 const setup=panel==="operasional"&&a.role==="owner"?await bookingOnboarding(a):null;
 const label=links.find(([id])=>id===panel)[1];
 return <BookingWorkspace actor={a} current={panel}><div className="mumix-work-content" data-booking-panel={panel}><div className="page-heading"><h1>{label}</h1><p>{role}</p></div>{setup&&<Onboarding title="Siapkan layanan reservasi Anda" steps={setup}/>}<div className="mumix-work-group" key={panel}>{a.role==='admin'?<Admin panel={panel}/>:panel==='operasional'?<Operator/>:panel==='laporan'?<Reports owner={a.role==='owner'}/>:a.role==='owner'?<Owner panel={panel}/>:null}</div></div></BookingWorkspace>;
}
