import SubmitButton from "./submit-button";
import Link from "next/link";
import type {ReactNode} from "react";
import DashboardShell from "./dashboard-shell";
import WorkspaceNav from "./workspace-nav";
import {logoutAction} from "../actions";
export default function Workspace({role,entitled,children}:{role:"ADMIN"|"OWNER"|"CASHIER";entitled:boolean;children:ReactNode}){
 const label=role==="ADMIN"?"Admin MUMIX":role==="OWNER"?"Pemilik outlet":"Kasir";
 return <DashboardShell product="Order" role={label} navigation={<WorkspaceNav role={role} entitled={entitled}/>} account={<>{role==="OWNER"&&<Link href="/dashboard/subscription">Langganan</Link>}<Link href={role==="ADMIN"?"/change-password?area=admin":"/change-password"}>Ganti kata sandi</Link><form action={logoutAction.bind(null,role==="ADMIN"?"admin":"customer")}><SubmitButton pendingLabel="Memproses…">Keluar</SubmitButton></form></>}><div className="workspace-content mumix-order-dashboard">{children}</div></DashboardShell>;
}
