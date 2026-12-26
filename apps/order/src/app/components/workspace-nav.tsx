"use client";
import Link from "next/link";
import {usePathname,useSearchParams} from "next/navigation";
import {DashboardNavIcon} from "./dashboard-shell";
import type {ComponentProps} from "react";
type Item={href:string;label:string;icon:ComponentProps<typeof DashboardNavIcon>["name"]};
export default function WorkspaceNav({role,entitled}:{role:"ADMIN"|"OWNER"|"CASHIER";entitled:boolean}){
 const pathname=usePathname(),params=useSearchParams();
 const items:Item[]=role==="ADMIN"?[{href:"/admin",label:"Ringkasan",icon:"home"},{href:"/admin?bagian=pelanggan",label:"Pelanggan",icon:"account"},{href:"/admin?bagian=aktivasi",label:"Buat akun pelanggan",icon:"account"},{href:"/admin?bagian=paket",label:"Paket langganan",icon:"wallet"},{href:"/admin?bagian=riwayat",label:"Riwayat langganan",icon:"chart"},{href:"/admin?bagian=monitoring",label:"Monitoring Aktivitas",icon:"activity"}]:[
 {href:"/dashboard",label:"Ringkasan",icon:"home"},
 {href:"/dashboard/orders",label:"Pesanan",icon:"orders"},
 ...(entitled?[{href:"/dashboard/manage",label:role==="OWNER"?"Operasional":"Ketersediaan",icon:"settings" as const}]:[]),
 ...(role==="OWNER"?[{href:"/dashboard/reports",label:"Laporan",icon:"chart" as const}]:[])];
 return <nav className="workspace-nav" aria-label="Menu utama">{items.map(item=>{
 const active=role==="ADMIN"? (item.href.split("?",2)[1]??"bagian=ringkasan")==="bagian="+(["pelanggan","aktivasi","paket","riwayat","monitoring"].includes(params.get("bagian")??"")?params.get("bagian"):"ringkasan"):item.href==="/dashboard"?pathname===item.href:pathname===item.href||pathname.startsWith(item.href+"/");
 return <Link key={item.href} href={item.href} aria-current={active?"page":undefined} className={active?"nav-item active":"nav-item"}><DashboardNavIcon name={item.icon}/><span>{item.label}</span></Link>;
 })}</nav>;
}
