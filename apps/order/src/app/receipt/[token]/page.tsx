import {notFound} from "next/navigation";
import {publicReceipt} from "@/modules/order/service";
import Refresh from "@/app/components/refresh";
import Print from "@/app/components/print";
import {Icon} from "@/app/components/icons";
const rupiah=(n:bigint)=>"Rp"+n.toLocaleString("id-ID");
export const dynamic="force-dynamic";
export default async function Receipt({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 const o=await publicReceipt(token).catch(()=>null);
 if(!o)notFound();
 const paid=o.status==="PAID";
 return <div className="digital-receipt"><section className={"receipt-status no-print "+(paid?"":o.status==="PENDING"?"pending":"terminal")}><Icon name={paid?"check":o.status==="PENDING"?"clock":"orders"} size={32}/><h2>{paid?"Lunas":o.status==="PENDING"?"Menunggu pembayaran":o.status==="EXPIRED"?"Kedaluwarsa":"Dibatalkan"}</h2><span className="receipt-number">#{o.number.toString().padStart(3,"0")}</span><p>{o.table_name}{o.guest_name?" · "+o.guest_name:""}</p>{o.status==="PENDING"?<><p>Silakan tunjukkan nomor pesanan kepada kasir.</p><Refresh/></>:null}</section><section className="panel receipt"><h1>{o.outlet.name}</h1><p>Pesanan #{o.number.toString().padStart(3,"0")} · {o.table_name}</p>{o.guest_name?<p>{o.guest_name}</p>:null}<hr/><div className="receipt-lines">{o.lines.map((l,i)=><div key={i} className="summary"><div><span>{l.quantity}× {l.menu_name} {l.variant_name??""}</span>{Array.isArray(l.additions)?l.additions.map((v,i)=>v&&typeof v==="object"&&!Array.isArray(v)&&typeof v.name==="string"?<div className="small" key={i}>+ {v.name}</div>:null):null}{l.note?<div className="small">{l.note}</div>:null}</div><strong>{rupiah(l.line_total)}</strong></div>)}</div><hr/><p>Subtotal {rupiah(o.subtotal)}</p><p>Layanan {rupiah(o.service_fee)}</p><p>Pajak {rupiah(o.tax)}</p><h2>Total {rupiah(o.total)}</h2>{paid?<><p>{o.method_name} · Diterima {rupiah(o.tendered??0n)} · Kembalian {rupiah(o.change_amount??0n)}</p><p><strong>LUNAS</strong></p><Print/></>:null}<p className="small">Powered by MUMIX</p></section></div>;
}
