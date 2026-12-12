import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import LoginForm from './login-form';
export const dynamic='force-dynamic';
export default async function Login({searchParams}){
 const query=await searchParams;
 if(!query.password&&!query.email){
  const areas=query.area==='admin'?['admin']:query.area==='customer'?['customer']:['customer','admin'];
  for(const area of areas){const actor=await currentSession(area);if(actor)redirect((actor.must_change_password?'/dashboard/change-password':'/dashboard')+(area==='admin'?'?area=admin':''));}
 }
 return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><p className="mumix-auth-eyebrow">MUMIX BOOKING</p><h1>Masuk ke akun</h1><p className="mumix-auth-description">Kelola reservasi dan jadwal usaha Anda.</p></div>{query.password==='setup'&&<p role="status">Kata sandi berhasil diatur. Silakan masuk.</p>}{query.password==='changed'&&<p role="status">Kata sandi berhasil diperbarui. Silakan masuk kembali.</p>}{query.email==='setup'&&<p role="status">Email berhasil dikonfirmasi. Periksa email baru untuk mengatur kata sandi pertama.</p>}{query.email==='changed'&&<p role="status">Email berhasil dikonfirmasi. Silakan masuk menggunakan email baru dan kata sandi sebelumnya.</p>}<LoginForm/></section></div>;
}
