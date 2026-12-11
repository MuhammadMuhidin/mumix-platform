import {redirect} from "next/navigation";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {tenantTask} from "@/modules/auth/guards";
import {config} from "@/shared/config";

export default async function SubscriptionPage(){
 const actor=await requirePage();
 if(actor.role!=="OWNER")redirect(actor.role==="ADMIN"?"/admin":"/dashboard");
 const info=await tenantTask(await sessionToken("customer"),{owner:true},async(tx,a)=>{
  const [outlet]=await tx.$queryRaw<{subscription_end:Date;as_of:Date}[]>`SELECT subscription_end,statement_timestamp() AS as_of FROM outlets WHERE id=${a.tenant_id}::uuid`;
  const [plan]=await tx.$queryRaw<{plan_name:string;duration_days:number;starts_at:Date;ends_at:Date}[]>`SELECT plan_name,duration_days,starts_at,ends_at FROM subscriptions WHERE tenant_id=${a.tenant_id}::uuid AND starts_at<=statement_timestamp() ORDER BY starts_at DESC,ends_at DESC LIMIT 1`;
  return {outlet,plan};
 });
 const pending=info.outlet.subscription_end.getTime()===0;
 const end=pending?null:info.outlet.subscription_end;
 const remaining=end?Math.max(0,Math.ceil((end.getTime()-info.outlet.as_of.getTime())/86400000)):0;
 const format=(d:Date)=>d.toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})+" WIB";
 const whatsapp=config().WHATSAPP_NUMBER;
 return <div className="stack"><div className="page-heading"><h1>Langganan saya</h1></div><section className="panel stack"><div className="summary"><h2>{info.plan?.plan_name??"Belum ada paket"}</h2><span className="badge">{pending?"Menunggu aktivasi":actor.entitled?"Aktif":"Kedaluwarsa"}</span></div><p>Durasi paket: {info.plan?info.plan.duration_days+" hari":"—"}</p><p>Mulai paket: {info.plan?format(info.plan.starts_at):"—"}</p><p>Berakhir: {end?format(end):"—"}</p><p>Sisa masa aktif: {remaining} hari</p><p>Perpanjangan otomatis: Tidak</p>{!actor.entitled&&<p>{pending?"Aktifkan langganan untuk menjalankan operasional.":"Data tetap tersedia untuk dibaca."}</p>}{whatsapp&&<a className="cta" href={"https://wa.me/"+whatsapp+"?text="+encodeURIComponent("Saya ingin "+(pending?"mengaktifkan":"memperpanjang")+" langganan MUMIX ORDER.")}>{pending?"Aktifkan via WhatsApp":"Perpanjang via WhatsApp"}</a>}</section></div>;
}
