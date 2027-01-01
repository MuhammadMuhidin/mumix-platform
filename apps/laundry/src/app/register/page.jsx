import TrialSignup from '../components/trial-signup';
import Link from 'next/link';
import {signupEnabled} from '../../server/signup.mjs';

export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};

export default async function Page(){
 if(!await signupEnabled())return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><h1>Pendaftaran belum dibuka</h1><p>Hubungi admin MUMIX untuk membuat akun.</p><Link href="/login">Masuk</Link></section></div>;
 return <TrialSignup product="MUMIX LAUNDRY" endpoint="/api/auth/signup" loginPath="/login" dashboardPath="/dashboard" nameLabel="Nama usaha laundry"/>;
}
