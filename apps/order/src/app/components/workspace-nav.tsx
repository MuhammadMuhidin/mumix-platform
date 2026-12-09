"use client";
import Link from "next/link";
import {usePathname,useSearchParams} from "next/navigation";
import {Icon,type IconName} from "./icons";
type Item={href:string;label:string;icon:IconName};
export default function WorkspaceNav({role,entitled}:{role:"ADMIN"|"OWNER"|"CASHIER";entitled:boolean}){
 const pathname=usePathname(),params=useSearchParams();
 const items:Item[]=role==="ADMIN"?[{href:"/admin",label:"Ringkasan",icon:"grid"},{href:"/admin?bagian=pelanggan",label:"Pelanggan",icon:"users"},{href:"/admin?bagian=aktivasi",label:"Buat akun pelanggan",icon:"users"},{href:"/admin?bagian=paket",label:"Paket langganan",icon:"menu"},{href:"/admin?bagian=riwayat",label:"Riwayat langganan",icon:"chart"}]:[
 {href:"/dashboard",label:"Ringkasan",icon:"grid"},
 {href:"/dashboard/orders",label:"Pesanan",icon:"orders"},
 ...(entitled?[{href:"/dashboard/manage",label:role==="OWNER"?"Operasional":"Ketersediaan",icon:"menu" as const}]:[]),
 ...(role==="OWNER"?[{href:"/dashboard/reports",label:"Laporan",icon:"chart" as const}]:[])];
 return <nav className="workspace-nav" aria-label="Menu utama">{items.map(item=>{
 const active=role==="ADMIN"? (item.href.split("?",2)[1]??"bagian=ringkasan")==="bagian="+(["pelanggan","aktivasi","paket","riwayat"].includes(params.get("bagian")??"")?params.get("bagian"):"ringkasan"):item.href==="/dashboard"?pathname===item.href:pathname===item.href||pathname.startsWith(item.href+"/");
 return <Link key={item.href} href={item.href} aria-current={active?"page":undefined} className={active?"nav-item active":"nav-item"}><Icon name={item.icon}/><span>{item.label}</span></Link>;
 })}</nav>;
}
