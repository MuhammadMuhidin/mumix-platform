import Onboarding from "../components/onboarding";
import {bookingOnboarding} from "../../server/onboarding.mjs";
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import Logout from './logout';
import DashboardShell from '../components/dashboard-shell';
import BookingWorkspaceNav from './workspace-nav';
import Admin from './admin';
import Owner from './owner';
import Operator from './operator';
import Reports from './reports';
export const dynamic='force-dynamic';
export default async function Dashboard({searchParams}){
 const a=await currentSession();if(!a)redirect('/login');if(a.must_change_password)redirect('/dashboard/change-password');
 const role=({admin:'Admin MUMIX',owner:'Pemilik usaha',staff:'Staf'})[a.role];
 const adminLinks=[['pelanggan','Pelanggan'],['paket','Paket langganan'],['langganan','Aktivasi langganan'],['akun','Pengaturan akun']];
 const ownerLinks=[['usaha','Profil & jadwal usaha'],['sumber-daya','Sumber daya'],['layanan','Layanan'],['pembayaran','Metode pembayaran'],['staf','Staf'],['jadwal','Blok jadwal & sesi'],['media','Foto & QRIS'],['publikasi','Publikasi']];
 const links=a.role==='admin'?adminLinks:[['operasional','Reservasi'],['laporan','Laporan'],...(a.role==='owner'?ownerLinks:[])];
 const {bagian}=await searchParams;
 const panel=links.some(([id])=>id===bagian)?bagian:links[0][0];
 const setup=panel==="operasional"&&a.role==="owner"?await bookingOnboarding(a):null;
 const label=links.find(([id])=>id===panel)[1];
 return <DashboardShell product="Booking" role={role} navigation={<BookingWorkspaceNav links={links} current={panel}/>} account={<><Link href="/dashboard/change-password">Ganti kata sandi</Link><Logout/></>}><div className="mumix-work-content" data-booking-panel={panel}><div className="page-heading"><h1>{label}</h1><p>{role}</p></div>{setup&&<Onboarding title="Siapkan layanan reservasi Anda" steps={setup}/>}<div className="mumix-work-group" key={panel}>{a.role==='admin'?<Admin panel={panel}/>:panel==='operasional'?<Operator/>:panel==='laporan'?<Reports owner={a.role==='owner'}/>:a.role==='owner'?<Owner panel={panel}/>:null}</div></div></DashboardShell>;
}
