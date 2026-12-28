import {tableCatalog} from "./catalog";
import Cart from "@/app/components/cart";
export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false}};
export default async function TableMenu({params}:{params:Promise<{slug:string;token:string}>}){
 const {slug,token}=await params;
 const catalog=await tableCatalog(slug,token);
 return <Cart catalog={catalog} mode={{mode:"QR",slug,token}}/>;
}
