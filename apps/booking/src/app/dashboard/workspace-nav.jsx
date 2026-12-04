import Link from 'next/link';
import {WorkIcon} from './work-ui';
const icons={operasional:'calendar',laporan:'chart',usaha:'settings','sumber-daya':'room',layanan:'calendar',pembayaran:'wallet',staf:'users',jadwal:'clock',media:'image',publikasi:'globe',pelanggan:'users',paket:'wallet',langganan:'check',akun:'settings'};
export default function BookingWorkspaceNav({links,current,ssoAdmin}){
 const groups=[['Operasional',['operasional','laporan','jadwal']],['Pengaturan usaha',['usaha','sumber-daya','layanan','pembayaran','staf','media','publikasi']],['Administrasi',['pelanggan','paket','langganan','akun']]];
 return <>{groups.map(([title,ids])=>{const selected=links.filter(([id])=>ids.includes(id));return selected.length>0&&<nav className="booking-nav-group" aria-label={title} key={title}><span className="booking-nav-label">{title}</span>{selected.map(([id,label])=><Link key={id} href={'/dashboard?'+(ssoAdmin?'area=admin&':'')+'bagian='+id} aria-current={current===id?'page':undefined}><WorkIcon name={icons[id]}/>{label}</Link>)}</nav>;})}</>;
}
