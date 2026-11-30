import {redirect} from "next/navigation";
import Link from "next/link";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {tenantTask} from "@/modules/auth/guards";
import {logoutAction} from "../actions";
export default async function Dashboard(){
 const actor=await requirePage();
 if(actor.role==="ADMIN")redirect("/admin");
 const outlet=await tenantTask(await sessionToken(),{},async (tx,a)=>{
  const [row]=await tx.$queryRaw<{name:string;slug:string;subscription_end:Date;timezone:string}[]>`SELECT name,slug,subscription_end,timezone FROM outlets WHERE id=${a.tenant_id}::uuid`;
  return row;
 });
 if(!outlet)redirect("/login");
 const remaining=Math.ceil((outlet.subscription_end.getTime()-Date.now())/86400000);
 return <><div className="summary"><div><p className="muted">{actor.role==="OWNER"?"Pemilik outlet":"Kasir"}</p><h1>{outlet.name}</h1></div><form action={logoutAction}><button type="submit" className="secondary">Keluar</button></form></div><section className="panel"><h2>Informasi akun</h2><p>Slug: {outlet.slug}</p>{actor.role==="OWNER"?<><p>Status: {actor.entitled?"Aktif":"Kedaluwarsa · akses baca saja"}</p>{remaining>0&&remaining<=7?<p role="status" className="error">Langganan berakhir dalam {remaining} hari. Hubungi MUMIX untuk perpanjangan.</p>:null}<p>Berakhir: {outlet.subscription_end.toLocaleString("id-ID",{timeZone:outlet.timezone})} ({outlet.timezone})</p></>:null}{actor.role==="OWNER"?<p><Link href="/dashboard/reports">Laporan penjualan</Link></p>:null}<p><Link href="/dashboard/orders">Pesanan dan riwayat</Link></p>{actor.entitled?<p><Link href="/dashboard/manage">Pengaturan operasional</Link></p>:null}<Link href="/change-password">Ganti kata sandi</Link></section></>;
}
