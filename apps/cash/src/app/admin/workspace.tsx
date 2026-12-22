import Link from "next/link";
import type {ReactNode} from "react";
import DashboardShell, {DashboardNavIcon} from "../components/dashboard-shell";
import {ActionForm} from "../forms";
export const tabs = {ringkasan:"Ringkasan",pelanggan:"Pelanggan",paket:"Paket Langganan",langganan:"Langganan",monitoring:"Monitoring",pengaturan:"Pengaturan"} as const;
export type Tab=keyof typeof tabs;
const navIcons={ringkasan:"home",pelanggan:"account",paket:"wallet",langganan:"calendar",monitoring:"activity",pengaturan:"settings"} as const;
const icons:Record<string,string>={
  ringkasan:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  pelanggan:"M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 21v-2a4 4 0 0 0-3-4M17 3a4 4 0 0 1 0 8",
  paket:"M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
  langganan:"M3 5h18v16H3zM7 2v6M17 2v6M3 10h18M8 15l3 3 5-5",
  monitoring:"M3 12h4l3-8 4 16 3-8h4",
  pengaturan:"M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10",
  ACTIVE:"M4 12l5 5L20 6",PENDING:"M12 7v5l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",
  ENDING:"M12 7v5l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",EXPIRED:"M6 6l12 12M18 6 6 18",
  SUSPENDED:"M8 5v14M16 5v14",REVOKED:"M5 5l14 14M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",
};
export function Icon({name}:{name:string}){return <svg className="cash-admin-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={icons[name]??icons.monitoring}/></svg>}
export function CashAdminWorkspace({current,children}:{current?:Tab;children:ReactNode}){return <DashboardShell product="Cash" role="Administrator" navigation={<nav className="tabs cash-admin-nav" aria-label="Administrasi platform">{Object.entries(tabs).map(([key,label])=><Link key={key} href={key==="ringkasan"?"/admin":"/admin?bagian="+key} prefetch={false} aria-current={current===key?"page":undefined}><DashboardNavIcon name={navIcons[key as Tab]}/>{label}</Link>)}</nav>} account={<><Link href="/admin/change-password">Ganti kata sandi</Link><ActionForm path="/api/auth/logout" label="Keluar" logout fixed={{area:"admin"}}/></>}>{children}</DashboardShell>}
