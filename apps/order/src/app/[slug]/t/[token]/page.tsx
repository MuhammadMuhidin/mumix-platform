import {notFound} from "next/navigation";
import {publicCatalog} from "@/modules/order/service";
import Cart from "@/app/components/cart";
export const dynamic="force-dynamic";
export default async function TableMenu({params}:{params:Promise<{slug:string;token:string}>}){
 const {slug,token}=await params;
 const catalog=await publicCatalog(slug,token).catch(()=>null);
 if(!catalog)notFound();
 return <Cart catalog={catalog} mode={{mode:"QR",slug,token}}/>;
}
