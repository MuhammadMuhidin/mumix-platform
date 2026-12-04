import Link from 'next/link';
import DashboardShell from '../components/dashboard-shell';
import Logout from './logout';
import BookingWorkspaceNav from './workspace-nav';
import {accountUrl} from '../../server/admin-sso.mjs';
export function bookingWorkspaceContext(actor){
 const role=({admin:'Admin MUMIX',owner:'Pemilik usaha',staff:'Staf'})[actor.role];
 const adminLinks=[['pelanggan','Pelanggan'],['paket','Paket langganan'],['langganan','Aktivasi langganan'],['akun','Pengaturan akun']];
 const ownerLinks=[['usaha','Profil & jadwal usaha'],['sumber-daya','Sumber daya'],['layanan','Layanan'],['pembayaran','Metode pembayaran'],['staf','Staf'],['jadwal','Blok jadwal & sesi'],['media','Foto & QRIS'],['publikasi','Publikasi']];
 const links=actor.role==='admin'?adminLinks:[['operasional','Reservasi'],['laporan','Laporan'],...(actor.role==='owner'?ownerLinks:[])];
 return {role,links};
}
export default function BookingWorkspace({actor,current,children}){const {role,links}=bookingWorkspaceContext(actor);return <DashboardShell product="Booking" role={role} navigation={<BookingWorkspaceNav links={links} current={current} ssoAdmin={Boolean(actor.sso_sid)}/>} account={<>{actor.sso_sid&&<Link href="https://auth.mumix.biz.id/portal" prefetch={false}>Portal admin MUMIX</Link>}<Link href={actor.sso_sid?accountUrl():"/dashboard/change-password"}>Ganti kata sandi</Link><Logout admin={Boolean(actor.sso_sid)}/></>}>{children}</DashboardShell>}
