import Link from 'next/link';
import {redirect} from 'next/navigation';
import {currentSession} from '../../../server/page-session.mjs';
import PasswordForm from './password-form';
export default async function ChangePasswordPage(){
 const actor=await currentSession();
 if(!actor)redirect('/login');
 if(actor.role!=='admin')redirect('/dashboard');
 return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Ganti kata sandi</h1><p>Gunakan minimal 12 karakter. Sesi lain akan berakhir setelah disimpan.</p></div><PasswordForm/><Link href="/dashboard">Batal</Link></section></div>;
}
