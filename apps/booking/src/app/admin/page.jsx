import {redirect} from 'next/navigation';
import {currentSession,resolveDestination} from '../../server/page-session.mjs';
import BookingWorkspace,{bookingWorkspaceContext} from '../dashboard/workspace';
import Admin from '../dashboard/admin';
export const dynamic='force-dynamic';
export default async function AdminPage({searchParams}){
 const actor=await currentSession();const destination=resolveDestination(actor);if(destination!=='/admin')redirect(destination);
 const {links}=bookingWorkspaceContext(actor);
 const {bagian}=await searchParams;
 const panel=links.some(([id])=>id===bagian)?bagian:links[0][0];
 const label=links.find(([id])=>id===panel)[1];
 return <BookingWorkspace actor={actor} current={panel}><div className="mumix-work-content" data-booking-panel={panel}><div className="page-heading"><h1>{label}</h1></div><div className="mumix-work-group" key={panel}><Admin panel={panel}/></div></div></BookingWorkspace>;
}
