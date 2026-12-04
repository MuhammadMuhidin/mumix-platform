import Link from "next/link";
import type {ReactNode} from "react";
import DashboardShell from "./dashboard-shell";
import WorkspaceNav from "./workspace-nav";
import {logoutAction} from "../actions";
import {ssoRequired,accountUrl} from "@/modules/auth/admin-sso.mjs";
export default function Workspace({role,entitled,children}:{role:"ADMIN"|"OWNER"|"CASHIER";entitled:boolean;children:ReactNode}){
 const label=role==="ADMIN"?"Admin MUMIX":role==="OWNER"?"Pemilik outlet":"Kasir";
 return <DashboardShell product="Order" role={label} navigation={<WorkspaceNav role={role} entitled={entitled}/>} account={<>{role==="ADMIN"&&ssoRequired()&&<Link href="https://auth.mumix.biz.id/portal" prefetch={false}>Portal admin MUMIX</Link>}<Link href={role==="ADMIN"&&ssoRequired()?accountUrl():"/change-password"}>Ganti kata sandi</Link><form action={logoutAction.bind(null,role==="ADMIN")}><button type="submit">Keluar</button></form></>}><div className="workspace-content mumix-order-dashboard">{children}</div></DashboardShell>;
}
