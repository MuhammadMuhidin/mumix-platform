import Link from 'next/link';
import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import LoginForm from './login-form';
import {ssoRequired} from '../../server/admin-sso.mjs';
export const dynamic='force-dynamic';
export default async function Login(){
 if(await currentSession())redirect('/dashboard');
 return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><p className="mumix-auth-eyebrow">MUMIX BOOKING</p><h1>Masuk ke akun</h1><p className="mumix-auth-description">Kelola reservasi dan jadwal usaha Anda.</p></div><LoginForm/>{ssoRequired()&&<Link className="mumix-auth-cancel" href="/api/admin/sso/start" prefetch={false}>Masuk sebagai admin platform</Link>}</section></div>;
}
