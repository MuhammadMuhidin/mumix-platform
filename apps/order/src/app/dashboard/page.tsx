import {redirect} from "next/navigation";
import Link from "next/link";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {tenantTask} from "@/modules/auth/guards";
import {Icon,type IconName} from "../components/icons";
export default async function Dashboard(){
 const actor=await requirePage();
 if(actor.role==="ADMIN")redirect("/admin");
 const outlet=await tenantTask(await sessionToken(),{},async (tx,a)=>{
  const [row]=await tx.$queryRaw<{name:string;slug:string;subscription_end:Date;timezone:string;remaining:number}[]>`SELECT name,slug,subscription_end,timezone,(subscription_end AT TIME ZONE timezone)::date - (statement_timestamp() AT TIME ZONE timezone)::date AS remaining FROM outlets WHERE id=${a.tenant_id}::uuid`;
  return row;
 });
 if(!outlet)redirect("/login");
 const remaining=outlet.remaining;
 const links:{href:string;title:string;description:string;icon:IconName}[]=[{href:"/dashboard/orders",title:"Pesanan dan riwayat",description:"Lihat antrean pembayaran dan transaksi terdahulu.",icon:"orders"},...(actor.entitled?[{href:"/dashboard/manage",title:actor.role==="OWNER"?"Pengaturan operasional":"Ketersediaan menu",description:actor.role==="OWNER"?"Kelola katalog, meja, kasir dan pengaturan outlet.":"Atur ketersediaan menu dan penerimaan pesanan.",icon:"menu" as const}]:[]),...(actor.role==="OWNER"?[{href:"/dashboard/reports",title:"Laporan penjualan",description:"Pantau transaksi lunas dan ekspor laporan.",icon:"chart" as const}]:[])];
 return <><section className="dashboard-hero"><span className="badge">{actor.role==="OWNER"?"Pemilik outlet":"Kasir"}</span><h1>{outlet.name}</h1><p>Kelola aktivitas outlet dari ruang kerja Anda.</p>{actor.entitled?<div className="order-dashboard-actions"><Link className="cta" href="/dashboard/orders/new">Buat pesanan</Link><Link className="cta secondary" href="/dashboard/orders">Buka antrean pesanan <Icon name="arrow" size={16}/></Link></div>:null}</section>{actor.role==="OWNER"?<section className="panel stack"><div className="summary"><h2>Langganan</h2><span className={actor.entitled?"badge":"badge danger"}>{actor.entitled?"Aktif":"Kedaluwarsa · akses baca saja"}</span></div><p className="small">Slug: {outlet.slug}</p><p>Berakhir: <strong>{outlet.subscription_end.toLocaleString("id-ID",{timeZone:outlet.timezone})}</strong></p>{actor.entitled&&[7,3,1].includes(remaining)?<p role="status" className="notice">Langganan berakhir dalam {remaining} hari. Hubungi MUMIX untuk perpanjangan.</p>:null}</section>:null}<h2>Menu kerja</h2><div className="grid order-dashboard-links">{links.map(l=><Link className="panel action-card" href={l.href} key={l.href}><span className="icon-tile"><Icon name={l.icon}/></span><h3>{l.title}</h3><p>{l.description}</p><span className="action-bottom">Buka <Icon name="arrow" size={16}/></span></Link>)}</div></>;
}
