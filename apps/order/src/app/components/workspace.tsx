import Link from "next/link";
import type {ReactNode} from "react";
import DashboardShell from "./dashboard-shell";
import WorkspaceNav from "./workspace-nav";
import {logoutAction} from "../actions";
export default function Workspace({role,entitled,children}:{role:"ADMIN"|"OWNER"|"CASHIER";entitled:boolean;children:ReactNode}){
 const label=role==="ADMIN"?"Admin MUMIX":role==="OWNER"?"Pemilik outlet":"Kasir";
 return <DashboardShell product="Order" role={label} navigation={<WorkspaceNav role={role} entitled={entitled}/>} account={<><Link href="/change-password">Ganti kata sandi</Link>{role==="ADMIN"&&<Link href="/admin/security">Verifikasi dua langkah</Link>}<form action={logoutAction}><button type="submit">Keluar</button></form></>}><div className="workspace-content mumix-order-dashboard">{children}</div></DashboardShell>;
}
