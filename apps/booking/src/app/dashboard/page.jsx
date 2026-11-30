import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import Logout from './logout';
import Admin from './admin';
import Owner from './owner';
import Operator from './operator';
import Reports from './reports';
export const dynamic='force-dynamic';
export default async function Dashboard(){
 const a=await currentSession();if(!a)redirect('/login');
 const role=({admin:'Admin MUMIX',owner:'Pemilik usaha',staff:'Staf'})[a.role];
 const links=a.role==='admin'?[['pelanggan','Pelanggan & paket']]:[...(a.role==='owner'?[['usaha','Pengaturan usaha']]:[]),['operasional','Reservasi'],['laporan','Laporan']];
 return <div className="mumix-booking-dashboard"><aside className="mumix-work-sidebar"><div className="mumix-work-profile"><span aria-hidden="true">{role[0]}</span><div><strong>{role}</strong><small>Ruang kerja Booking</small></div></div><nav aria-label="Menu utama">{links.map(([id,label])=><a key={id} href={'#'+id}>{label}</a>)}</nav><Logout/></aside><div className="mumix-work-content"><section className="mumix-work-hero"><span>MUMIX BOOKING</span><h1>Dashboard</h1><p>{role} · Kelola reservasi dan aktivitas usaha Anda.</p></section>{a.role==='admin'&&<div id="pelanggan" className="mumix-work-group"><Admin/></div>}{a.role==='owner'&&<div id="usaha" className="mumix-work-group"><Owner/></div>}{a.role!=='admin'&&<><div id="operasional" className="mumix-work-group"><Operator/></div><div id="laporan" className="mumix-work-group"><Reports owner={a.role==='owner'}/></div></>}</div></div>;
}
