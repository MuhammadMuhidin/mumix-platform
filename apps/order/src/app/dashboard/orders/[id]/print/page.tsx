import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {orderDetail} from "@/modules/payment/service";
import Print from "@/app/components/print";
import {ReceiptLine,ReceiptPair} from "@/app/components/receipt-document";
const rupiah=(n:bigint)=>"Rp"+n.toLocaleString("id-ID");
export default async function PrintOrder({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{kind?:string}>}){
 const actor=await requirePage();if(actor.role==="ADMIN")redirect("/admin");
 const {id}=await params,{kind}=await searchParams;
 const d=await orderDetail(await sessionToken("customer"),id).catch(()=>null);if(!d||d.order.status!=="PAID")notFound();
 const o=d.order,kitchen=kind==="kitchen";
 return <>
  <div className="no-print summary order-receipt-actions"><Link href={"/dashboard/orders/"+id}>← Pesanan</Link><Print/></div>
  <section className="receipt panel order-receipt-document order-receipt-thermal" data-paper={d.settings.paper_width}>
   <div className="order-receipt-heading"><h3 className="order-receipt-kicker">{kitchen?"TIKET DAPUR":"STRUK PEMBAYARAN"}</h3><h2>{o.outlet.name}</h2><p className="order-receipt-reference">#{o.number.toString().padStart(3,"0")}</p></div>
   <dl className="order-receipt-details"><ReceiptPair label="Meja" value={o.table_name}/><ReceiptPair label="Waktu" value={o.paid_at?.toLocaleString("id-ID",{timeZone:o.outlet.timezone})}/>{o.guest_name&&<ReceiptPair label="Pelanggan" value={o.guest_name}/>}</dl>
   <div className="order-receipt-section"><h3>Rincian pesanan</h3>{o.lines.map(l=><ReceiptLine key={l.id} amount={kitchen?undefined:rupiah(l.line_total)}><strong>{l.quantity}× {l.menu_name} {l.variant_name??""}</strong>{Array.isArray(l.additions)?l.additions.map((v,i)=>v&&typeof v==="object"&&!Array.isArray(v)&&typeof v.name==="string"?<div key={i}>+ {v.name}</div>:null):null}{l.note?<div className="order-receipt-note">Catatan: {l.note}</div>:null}</ReceiptLine>)}</div>
   {!kitchen&&<><dl className="order-receipt-details"><ReceiptPair label="Subtotal" value={rupiah(o.subtotal)}/><ReceiptPair label="Layanan" value={rupiah(o.service_fee)}/><ReceiptPair label="Pajak" value={rupiah(o.tax)}/><ReceiptPair label="Total" value={rupiah(o.total)} total/></dl><dl className="order-receipt-details"><ReceiptPair label="Metode" value={o.method_name}/><ReceiptPair label="Diterima" value={rupiah(o.tendered??0n)}/><ReceiptPair label="Kembalian" value={rupiah(o.change_amount??0n)}/></dl></>}
   <div className="order-receipt-end"><strong>LUNAS</strong><p>MUMIX ORDER</p></div>
  </section>
 </>;
}
