import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {orderDetail} from "@/modules/payment/service";
import {cashierCatalog} from "@/modules/order/service";
import Cart from "@/app/components/cart";
export default async function Edit({params}:{params:Promise<{id:string}>}){
 const a=await requirePage();if(a.role==="ADMIN"||!a.entitled)redirect("/dashboard");
 const {id}=await params,token=await sessionToken("customer");
 const d=await orderDetail(token,id).catch(()=>null);if(!d||d.order.status!=="PENDING"||d.order.payment_started_at)notFound();
 const {catalog}=await cashierCatalog(token),o=d.order;
 return <><Link href={"/dashboard/orders/"+id}>← Pesanan</Link><Cart catalog={{...catalog,policy:{serviceBps:o.service_bps,taxBps:o.tax_bps,taxBase:o.tax_base==="SUBTOTAL_WITH_SERVICE"?"SUBTOTAL_WITH_SERVICE":"SUBTOTAL"}}} mode={{mode:"EDIT",orderId:id,version:o.version,guestName:o.guest_name??"",initial:o.lines.map(l=>({lineId:l.id,menuId:l.menu_id,variantId:l.variant_id,additionIds:l.option_ids,quantity:l.quantity,note:l.note??""})),snapshots:o.lines.map(l=>({lineId:l.id,menuId:l.menu_id,variantId:l.variant_id,additionIds:l.option_ids,unitPrice:Number(l.unit_price)}))}}/></>;
}
