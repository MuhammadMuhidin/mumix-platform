import {redirect} from 'next/navigation';
import {currentSession,resolveDestination} from '../../../server/page-session.mjs';
import {totpStatus} from '../../../server/admin-totp.mjs';
import BookingWorkspace from '../../dashboard/workspace';
import TotpSettings from './settings';
export const dynamic='force-dynamic';
export default async function Security(){
 const actor=await currentSession();const destination=resolveDestination(actor);if(destination!=='/admin')redirect(destination);
 const status=await totpStatus(actor);
 return <BookingWorkspace actor={actor}><TotpSettings enabled={status.enabled}/></BookingWorkspace>;
}
