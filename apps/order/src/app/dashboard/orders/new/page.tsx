import Link from "next/link";
import {redirect} from "next/navigation";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {cashierCatalog} from "@/modules/order/service";
import Cart from "@/app/components/cart";
export default async function NewOrder(){
 const a=await requirePage();
 if(a.role==="ADMIN"||!a.entitled)redirect("/dashboard");
 const {catalog,tables}=await cashierCatalog(await sessionToken("customer"));
 return <><Link href="/dashboard/orders">← Pesanan</Link><Cart catalog={catalog} mode={{mode:"CASHIER",tables}}/></>;
}
