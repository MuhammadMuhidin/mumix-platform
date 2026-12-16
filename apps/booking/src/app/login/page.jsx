import LoginShell from "../components/login-shell";
import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import LoginForm from './login-form';
export const dynamic='force-dynamic';
export default async function Login({searchParams}){
 const query=await searchParams;
 const area=query.area==='admin'?'admin':'customer';
 if(!query.password&&!query.email&&await currentSession(area))redirect(area==='admin'?'/dashboard?area=admin':'/dashboard');
 return <LoginShell product="MUMIX RESERVASI" description="Kelola reservasi dan jadwal usaha Anda." password={query.password} email={query.email}><LoginForm/></LoginShell>;
}
