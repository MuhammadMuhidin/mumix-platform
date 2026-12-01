import {notFound} from 'next/navigation';
import {publicCatalog} from '../../server/public.mjs';
import PublicBookingForm from '../components/public-booking-form';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};
export default async function PublicPage({params}){const {slug}=await params;let data;try{data=await publicCatalog(slug);}catch(e){if(e.status===404)notFound();throw e;}return <PublicBookingForm data={data} endpoint={'/api/public/'+encodeURIComponent(slug)}/>;}
