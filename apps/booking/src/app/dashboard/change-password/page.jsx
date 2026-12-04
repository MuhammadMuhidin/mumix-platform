import Link from 'next/link';
import BookingWorkspace from '../workspace';
import {redirect} from 'next/navigation';
import {currentSession} from '../../../server/page-session.mjs';
import Logout from '../logout';
import PasswordForm from './password-form';
import {accountUrl,ssoRequired} from '../../../server/admin-sso.mjs';
export default async function ChangePasswordPage({searchParams}){
 const {area}=await searchParams;
 if(area==='admin'&&ssoRequired()){
  const admin=await currentSession(true);
  if(!admin)redirect('/api/admin/sso/start');
  redirect(accountUrl());
 }
 const actor=await currentSession();
 if(!actor)redirect('/login');
 if(actor.role==='admin'&&actor.sso_sid)redirect(accountUrl());
 const card=<div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Ganti kata sandi</h1><p>{actor.must_change_password?'Buat kata sandi baru untuk melanjutkan.':'Sesi lain akan berakhir setelah disimpan.'} Gunakan minimal 15 karakter.</p></div><PasswordForm requiredChange={actor.must_change_password}/>{actor.must_change_password?<Logout/>:<Link className="mumix-auth-cancel" href="/dashboard">Batal</Link>}</section></div>;
 return actor.must_change_password?card:<BookingWorkspace actor={actor}>{card}</BookingWorkspace>;
}
