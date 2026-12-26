import Link from 'next/link';
import {DashboardNavIcon} from '../components/dashboard-shell';
/** @type {Record<string, import('react').ComponentProps<typeof DashboardNavIcon>['name']>} */
const icons={operasional:'calendar',laporan:'chart',usaha:'settings','sumber-daya':'location',layanan:'calendar',pembayaran:'wallet',staf:'account',jadwal:'clock',media:'image',publikasi:'globe',pelanggan:'account',paket:'wallet',langganan:'wallet',akun:'settings',monitoring:'activity'};
export default function BookingWorkspaceNav({links,current,area}){
 /** @type {Array<[string,string[]]>} */
 const groups=[['Operasional',['operasional','laporan','jadwal']],['Pengaturan usaha',['usaha','sumber-daya','layanan','pembayaran','staf','media','publikasi']],['Administrasi',['pelanggan','paket','langganan','akun','monitoring']]];
 return <>{groups.map(([title,ids])=>{const selected=links.filter(([id])=>ids.includes(id));return selected.length>0&&<nav className="booking-nav-group" aria-label={title} key={title}><span className="booking-nav-label">{title}</span>{selected.map(([id,label])=><Link key={id} href={'/dashboard?bagian='+id+(area==='admin'?'&area=admin':'')} aria-current={current===id?'page':undefined}><DashboardNavIcon name={icons[id]}/>{label}</Link>)}</nav>;})}</>;
}
