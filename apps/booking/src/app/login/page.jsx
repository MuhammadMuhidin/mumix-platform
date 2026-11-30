import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import LoginForm from './login-form';
import Link from 'next/link';
export const dynamic='force-dynamic';
export default async function Login(){
 if(await currentSession())redirect('/dashboard');
 return <div className="booking-auth"><Link href="/">← Beranda</Link><LoginForm/></div>;
}
