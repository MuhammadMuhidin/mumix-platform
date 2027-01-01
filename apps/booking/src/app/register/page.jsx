import Link from 'next/link';
import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import {publicCatalog} from '../../server/public.mjs';
import {signupEnabled} from '../../server/signup.mjs';
import PublicBookingForm from '../components/public-booking-form';
import TrialSignup from '../components/trial-signup';

export const dynamic='force-dynamic';
export const metadata={title:'Coba gratis 30 hari',robots:{index:false,follow:false}};

// A business published at this address before signup existed keeps its booking page.
async function existingBusiness(){
 try{return await publicCatalog('register');}
 catch(error){if(error.status===404)return null;throw error;}
}
export default async function Register(){
 const business=await existingBusiness();
 if(business)return <PublicBookingForm data={business} endpoint="/api/public/register"/>;
 if(await currentSession('customer'))redirect('/dashboard');
 if(!await signupEnabled())return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><h1>Pendaftaran belum dibuka</h1><p>Hubungi admin MUMIX untuk membuat akun.</p><Link href="/login" className="mumix-auth-cancel">Masuk</Link></section></div>;
 return <TrialSignup product="MUMIX RESERVASI" endpoint="/api/signup" loginPath="/login" dashboardPath="/dashboard" nameLabel="Nama usaha"/>;
}
