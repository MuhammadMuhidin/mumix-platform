import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {orderDetail} from "@/modules/payment/service";
import Print from "@/app/components/print";
const rupiah=(n:bigint)=>"Rp"+n.toLocaleString("id-ID");
export default async function PrintOrder({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{kind?:string}>}){
 const actor=await requirePage();if(actor.role==="ADMIN")redirect("/admin");
 const {id}=await params,{kind}=await searchParams;
 const d=await orderDetail(await sessionToken(),id).catch(()=>null);if(!d||d.order.status!=="PAID")notFound();
 const o=d.order,kitchen=kind==="kitchen";
 return <><div className="no-print summary"><Link href={"/dashboard/orders/"+id}>← Pesanan</Link><Print/></div><section className="receipt panel" style={{width:d.settings.paper_width+"mm",maxWidth:"100%",margin:"1rem auto"}}><h2>{o.outlet.name}</h2><h3>{kitchen?"TIKET DAPUR":"STRUK PEMBAYARAN"}</h3><p>#{o.number.toString().padStart(3,"0")} · {o.table_name}</p><p>{o.paid_at?.toLocaleString("id-ID",{timeZone:o.outlet.timezone})}</p>{o.guest_name?<p>{o.guest_name}</p>:null}<hr/>{o.lines.map(l=><div key={l.id}><strong>{l.quantity}× {l.menu_name} {l.variant_name??""}</strong>{Array.isArray(l.additions)?l.additions.map((v,i)=>v&&typeof v==="object"&&!Array.isArray(v)&&typeof v.name==="string"?<div key={i}>+ {v.name}</div>:null):null}{l.note?<div>{l.note}</div>:null}{!kitchen?<div>{rupiah(l.line_total)}</div>:null}<hr/></div>)}{!kitchen?<><p>Subtotal {rupiah(o.subtotal)}</p><p>Layanan {rupiah(o.service_fee)}</p><p>Pajak {rupiah(o.tax)}</p><h3>Total {rupiah(o.total)}</h3><p>{o.method_name}</p><p>Diterima {rupiah(o.tendered??0n)}</p><p>Kembalian {rupiah(o.change_amount??0n)}</p></>:null}<strong>LUNAS</strong><p>Powered by MUMIX</p></section></>;
}
