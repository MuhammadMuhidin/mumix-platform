import Link from "next/link";
import type {ReactNode} from "react";
import {Icon} from "./icons";
import WorkspaceNav from "./workspace-nav";
import {logoutAction} from "../actions";
export default function Workspace({role,entitled,children}:{role:"ADMIN"|"OWNER"|"CASHIER";entitled:boolean;children:ReactNode}){
 const label=role==="ADMIN"?"Admin MUMIX":role==="OWNER"?"Pemilik outlet":"Kasir";
 return <div className="workspace mumix-order-dashboard"><aside className="workspace-sidebar"><div className="workspace-role"><span className="icon-tile"><Icon name={role==="ADMIN"?"shield":"coffee"}/></span><div><strong>{label}</strong><small>Ruang kerja Order</small></div></div><WorkspaceNav role={role} entitled={entitled}/><div className="workspace-account"><Link className="nav-item" href="/change-password"><Icon name="lock"/>Kata sandi</Link><form action={logoutAction}><button className="nav-item logout" type="submit"><Icon name="logout"/>Keluar</button></form></div></aside><div className="workspace-content">{children}</div></div>;
}
