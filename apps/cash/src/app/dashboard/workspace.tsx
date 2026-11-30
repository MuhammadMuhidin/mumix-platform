import type {ReactNode} from "react";
import type {FinanceView} from "@/modules/finance/input";
import {ActionForm} from "@/app/forms";
import DashboardShell from "../components/dashboard-shell";
import {CashNav} from "./navigation";
export function CashWorkspace({current="",children}:{current?:FinanceView|"reports"|"transparency"|"settings"|"";children:ReactNode}){return <DashboardShell product="Cash" role="Bendahara" navigation={<CashNav current={current}/>} account={<ActionForm path="/api/auth/logout" label="Keluar" logout/>}>{children}</DashboardShell>;}
