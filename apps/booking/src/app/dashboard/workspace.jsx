import Link from 'next/link';
import DashboardShell from '../components/dashboard-shell';
import Logout from './logout';
import BookingWorkspaceNav from './workspace-nav';
export function bookingWorkspaceContext(actor){
 const role=({admin:'Admin MUMIX',owner:'Pemilik usaha',staff:'Staf'})[actor.role];
 const adminLinks=[['pelanggan','Pelanggan'],['paket','Paket langganan'],['langganan','Aktivasi langganan'],['monitoring','Monitoring'],['akun','Pengaturan akun']];
 const ownerLinks=[['usaha','Profil & jadwal usaha'],['sumber-daya','Sumber daya'],['layanan','Layanan'],['pembayaran','Metode pembayaran'],['staf','Staf'],['jadwal','Blok jadwal & sesi'],['media','Foto & QRIS'],['publikasi','Publikasi']];
 const links=actor.role==='admin'?adminLinks:[['operasional','Reservasi'],['laporan','Laporan'],...(actor.role==='owner'?ownerLinks:[])];
 return {role,links};
}
export default function BookingWorkspace({actor,current,children}){const {role,links}=bookingWorkspaceContext(actor);const area=actor.role==="admin"?"admin":"customer";return <DashboardShell product="Booking" role={role} navigation={<BookingWorkspaceNav links={links} current={current} area={area}/>} account={<>{actor.role==="owner"&&<Link href="/dashboard?bagian=langganan-saya">Langganan</Link>}<Link href={area==="admin"?"/dashboard/change-password?area=admin":"/dashboard/change-password"}>Ganti kata sandi</Link><Logout area={area}/></>}>{children}</DashboardShell>}
