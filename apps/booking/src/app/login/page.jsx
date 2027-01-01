import LoginShell from "../components/login-shell";
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {signupEnabled} from '../../server/signup.mjs';
import {currentSession} from '../../server/page-session.mjs';
import LoginForm from './login-form';
export const dynamic='force-dynamic';
export default async function Login({searchParams}){
 const query=await searchParams;
 const area=query.area==='admin'?'admin':'customer';
 if(!query.password&&!query.email&&await currentSession(area))redirect(area==='admin'?'/dashboard?area=admin':'/dashboard');
 const trialOpen=area==='customer'&&await signupEnabled();
 return <LoginShell product="MUMIX RESERVASI" description="Kelola reservasi dan jadwal usaha Anda." password={query.password} email={query.email}><LoginForm/>{trialOpen&&<Link href="/register" className="mumix-auth-cancel">Coba gratis 30 hari</Link>}</LoginShell>;
}
