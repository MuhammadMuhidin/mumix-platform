// @ts-nocheck
import Link from 'next/link';
import BookingWorkspace from '../workspace';
import {redirect} from 'next/navigation';
import {currentSession} from '../../../server/page-session.mjs';
import Logout from '../logout';
import PasswordForm from './password-form';
export default async function ChangePasswordPage({searchParams}){
 const area=(await searchParams).area==='admin'?'admin':'customer';
 const suffix=area==='admin'?'?area=admin':'';
 const actor=await currentSession(area);
 if(!actor)redirect('/login?area='+area);
 const card=<div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Ganti kata sandi</h1><p>{actor.must_change_password?'Buat kata sandi baru untuk melanjutkan.':'Sesi lain akan berakhir setelah disimpan.'} Gunakan minimal 15 karakter.</p></div><PasswordForm area={area} requiredChange={actor.must_change_password}/>{actor.must_change_password?<Logout area={area}/>:<Link className="mumix-auth-cancel" href={'/dashboard'+suffix}>Batal</Link>}</section></div>;
 return actor.must_change_password?card:<BookingWorkspace actor={actor}>{card}</BookingWorkspace>;
}
