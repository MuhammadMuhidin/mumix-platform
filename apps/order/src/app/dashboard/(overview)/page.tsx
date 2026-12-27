import Onboarding from "../../components/onboarding";
import {orderOnboarding} from "@/modules/catalog/onboarding";
import {redirect} from "next/navigation";
import Link from "next/link";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {tenantTask} from "@/modules/auth/guards";
import {ownerOverview} from "@/modules/report/owner-overview";
import {Icon,type IconName} from "../../components/icons";
export default async function Dashboard(){
 const actor=await requirePage();
 if(actor.role==="ADMIN")redirect("/admin");
 const outlet=await tenantTask(await sessionToken("customer"),{},async (tx,a)=>{
  const [row]=await tx.$queryRaw<{name:string;slug:string;subscription_end:Date;timezone:string;remaining:number}[]>`SELECT name,slug,subscription_end,timezone,(subscription_end AT TIME ZONE timezone)::date - (statement_timestamp() AT TIME ZONE timezone)::date AS remaining FROM outlets WHERE id=${a.tenant_id}::uuid`;
  return row;
 });
 if(!outlet)redirect("/login");
 const remaining=outlet.remaining;
 const pending=outlet.subscription_end.getTime()===0;
 const overview=actor.role==="OWNER"?await ownerOverview(await sessionToken("customer")):null;
 const setup=actor.role==="OWNER"&&actor.entitled?await orderOnboarding(await sessionToken("customer")):null;
 const rp=(n:bigint)=>"Rp"+n.toLocaleString("id-ID");
 const links:{href:string;title:string;description:string;icon:IconName}[]=[{href:"/dashboard/orders",title:"Pesanan dan riwayat",description:"Lihat antrean pembayaran dan transaksi terdahulu.",icon:"orders"},...(actor.entitled?[{href:"/dashboard/manage",title:actor.role==="OWNER"?"Pengaturan operasional":"Ketersediaan menu",description:actor.role==="OWNER"?"Kelola katalog, meja, kasir dan pengaturan outlet.":"Atur ketersediaan menu dan penerimaan pesanan.",icon:"menu" as const}]:[]),...(actor.role==="OWNER"?[{href:"/dashboard/reports",title:"Laporan penjualan",description:"Pantau transaksi lunas dan ekspor laporan.",icon:"chart" as const}]:[])];
 return <div className="order-owner stack">
  <section className="dashboard-hero mumix-page-toolbar">
   <div><span className="badge">{actor.role==="OWNER"?"Pemilik outlet":"Kasir"}</span><h1>{outlet.name}</h1>{overview?<span className="badge">{overview.open?"Buka":"Tidak menerima pesanan"}</span>:<p>Kelola aktivitas outlet dari ruang kerja Anda.</p>}</div>
   {actor.entitled?<div className="order-dashboard-actions"><Link className="cta" href="/dashboard/orders/new">Buat pesanan</Link><Link className="cta secondary" href="/dashboard/orders">Buka antrean pesanan <Icon name="arrow" size={16}/></Link></div>:null}
  </section>
  {overview&&<div className="owner-kpis">{[["Total pembayaran hari ini",rp(overview.summary.total)],["Transaksi lunas",overview.summary.count.toLocaleString("id-ID")],["Menunggu pembayaran",overview.pending.toLocaleString("id-ID")],["Rata-rata transaksi",rp(overview.summary.count?overview.summary.total/overview.summary.count:0n)],["Meja aktif",overview.tables.toLocaleString("id-ID")]].map(([label,value])=><section key={label} className="panel owner-kpi"><p>{label}</p><strong>{value}</strong></section>)}</div>}
  {actor.role==="OWNER"&&<div className="owner-overview-panels">
   {overview&&<section className="panel stack owner-overview-sales"><h2>Menu terlaris hari ini</h2>{overview.items.length?overview.items.map(m=><div key={m.name} className="stack"><div className="summary"><span>{m.name}</span><strong>{m.value.toLocaleString("id-ID")} terjual</strong></div><div className="owner-bar"><span style={{width:Number(m.value*10000n/(overview.items[0].value||1n))/100+"%"}}/></div></div>):<p className="muted">Belum ada transaksi lunas hari ini.</p>}<Link href="/dashboard/reports">Lihat laporan penjualan</Link></section>}
   <section className="panel stack owner-overview-subscription"><div className="summary"><h2>Langganan</h2><span className={actor.entitled?"badge":"badge danger"}>{actor.entitled?"Aktif":pending?"Menunggu aktivasi":"Kedaluwarsa · akses baca saja"}</span></div><p className="small">Slug: {outlet.slug}</p><p>Berakhir: <strong>{pending?"—":outlet.subscription_end.toLocaleString("id-ID",{timeZone:outlet.timezone})}</strong></p><Link href="/dashboard/subscription">Lihat detail langganan</Link>{pending?<p>Hubungi admin MUMIX untuk mengaktifkan langganan.</p>:null}{actor.entitled&&[7,3,1].includes(remaining)?<p role="status" className="notice">Langganan berakhir dalam {remaining} hari. Hubungi MUMIX untuk perpanjangan.</p>:null}</section>
  </div>}
  {setup&&<Onboarding title="Siapkan outlet Anda" steps={setup}/>}
  {actor.role==="CASHIER"&&<><h2>Menu kerja</h2><div className="grid order-dashboard-links">{links.map(l=><Link className="panel action-card" href={l.href} key={l.href}><span className="icon-tile"><Icon name={l.icon}/></span><h3>{l.title}</h3><p>{l.description}</p><span className="action-bottom">Buka <Icon name="arrow" size={16}/></span></Link>)}</div></>}
 </div>;
}
