import Link from 'next/link';
import BookingWorkspace from '../workspace';
import {redirect} from 'next/navigation';
import {currentSession,resolveDestination} from '../../../server/page-session.mjs';
import Logout from '../logout';
import PasswordForm from './password-form';
export default async function ChangePasswordPage(){
 const actor=await currentSession();
 if(!actor)redirect('/login');
 const card=<div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Ganti kata sandi</h1><p>{actor.must_change_password?'Buat kata sandi baru untuk melanjutkan.':'Sesi lain akan berakhir setelah disimpan.'} Gunakan minimal 15 karakter.</p></div><PasswordForm requiredChange={actor.must_change_password}/>{actor.must_change_password?<Logout/>:<Link className="mumix-auth-cancel" href={resolveDestination(actor)}>Batal</Link>}</section></div>;
 return actor.must_change_password?card:<BookingWorkspace actor={actor}>{card}</BookingWorkspace>;
}
