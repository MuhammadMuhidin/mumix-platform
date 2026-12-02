import {notFound} from "next/navigation";
import {publicReceipt} from "@/modules/order/service";
import Refresh from "@/app/components/refresh";
import Print from "@/app/components/print";
import {Icon} from "@/app/components/icons";
import {ReceiptLine,ReceiptPair} from "@/app/components/receipt-document";
const rupiah=(n:bigint)=>"Rp"+n.toLocaleString("id-ID");
export const dynamic="force-dynamic";
export default async function Receipt({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 const o=await publicReceipt(token).catch(()=>null);
 if(!o)notFound();
 const paid=o.status==="PAID";
 const status=paid?"Lunas":o.status==="PENDING"?"Menunggu pembayaran":o.status==="EXPIRED"?"Kedaluwarsa":"Dibatalkan";
 return <div className="digital-receipt">
  <section className={"receipt-status no-print "+(paid?"":o.status==="PENDING"?"pending":"terminal")}><Icon name={paid?"check":o.status==="PENDING"?"clock":"orders"} size={32}/><h2>{status}</h2><span className="receipt-number">#{o.number.toString().padStart(3,"0")}</span><p>{o.table_name}{o.guest_name?" · "+o.guest_name:""}</p>{o.status==="PENDING"?<><p>Silakan tunjukkan nomor pesanan kepada kasir.</p><Refresh/></>:null}</section>
  <section className="panel receipt order-receipt-document">
   <div className="order-receipt-heading"><p className="order-receipt-kicker">{paid?"Struk pembayaran":"Rincian pesanan"}</p><h1>{o.outlet.name}</h1><p className="order-receipt-reference">#{o.number.toString().padStart(3,"0")}</p></div>
   <dl className="order-receipt-details"><ReceiptPair label="Meja" value={o.table_name}/>{o.guest_name&&<ReceiptPair label="Pelanggan" value={o.guest_name}/>}</dl>
   <div className="order-receipt-section"><h3>Rincian pesanan</h3>{o.lines.map((l,i)=><ReceiptLine key={i} amount={rupiah(l.line_total)}><strong>{l.quantity}× {l.menu_name} {l.variant_name??""}</strong>{Array.isArray(l.additions)?l.additions.map((v,i)=>v&&typeof v==="object"&&!Array.isArray(v)&&typeof v.name==="string"?<div key={i}>+ {v.name}</div>:null):null}{l.note?<div className="order-receipt-note">Catatan: {l.note}</div>:null}</ReceiptLine>)}</div>
   <dl className="order-receipt-details"><ReceiptPair label="Subtotal" value={rupiah(o.subtotal)}/><ReceiptPair label="Layanan" value={rupiah(o.service_fee)}/><ReceiptPair label="Pajak" value={rupiah(o.tax)}/><ReceiptPair label="Total" value={rupiah(o.total)} total/></dl>
   {paid&&<dl className="order-receipt-details"><ReceiptPair label="Metode" value={o.method_name}/><ReceiptPair label="Diterima" value={rupiah(o.tendered??0n)}/><ReceiptPair label="Kembalian" value={rupiah(o.change_amount??0n)}/></dl>}
   <div className="order-receipt-end"><strong>{status}</strong><p>MUMIX ORDER</p></div>
   {paid&&<div className="order-receipt-actions no-print"><Print/></div>}
  </section>
 </div>;
}
