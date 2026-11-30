"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {Icon,type IconName} from "./icons";
type Item={href:string;label:string;icon:IconName};
export default function WorkspaceNav({role,entitled}:{role:"ADMIN"|"OWNER"|"CASHIER";entitled:boolean}){
 const pathname=usePathname();
 const items:Item[]=role==="ADMIN"?[{href:"/admin",label:"Pelanggan & paket",icon:"users"}]:[
 {href:"/dashboard",label:"Ringkasan",icon:"grid"},
 {href:"/dashboard/orders",label:"Pesanan",icon:"orders"},
 ...(entitled?[{href:"/dashboard/manage",label:role==="OWNER"?"Operasional":"Ketersediaan",icon:"menu" as const}]:[]),
 ...(role==="OWNER"?[{href:"/dashboard/reports",label:"Laporan",icon:"chart" as const}]:[])];
 return <nav className="workspace-nav" aria-label="Menu utama">{items.map(item=>{
 const active=item.href==="/dashboard"?pathname===item.href:pathname===item.href||pathname.startsWith(item.href+"/");
 return <Link key={item.href} href={item.href} aria-current={active?"page":undefined} className={active?"nav-item active":"nav-item"}><Icon name={item.icon}/><span>{item.label}</span></Link>;
 })}</nav>;
}
