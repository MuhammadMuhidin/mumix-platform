import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {session,sessionCookies} from '../../server/auth.mjs';
import {publicCatalog} from '../../server/public.mjs';
import PublicBookingForm from '../components/public-booking-form';
export const dynamic='force-dynamic';export const metadata={robots:{index:false,follow:false}};
export default async function Preview(){let a;try{a=await session((await cookies()).get(sessionCookies.customer)?.value,['owner']);}catch{redirect('/login');}const data=await publicCatalog(null,a);return <><p className="booking-precision-preview-notice" role="status">Pratinjau — tidak membuat reservasi nyata.</p><PublicBookingForm data={{...data,accepting:true}} endpoint="/api/operator" preview/></>;}
