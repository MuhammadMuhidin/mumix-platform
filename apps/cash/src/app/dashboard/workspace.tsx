import type {ReactNode} from "react";
import Link from "next/link";
import type {FinanceView} from "@/modules/finance/input";
import {ActionForm} from "@/app/forms";
import DashboardShell from "../components/dashboard-shell";
import {CashNav,CashSubnav} from "./navigation";
export function CashWorkspace({current="",children}:{current?:FinanceView|"reports"|"transparency"|"settings"|"";children:ReactNode}){return <DashboardShell product="Cash" role="Bendahara" navigation={<CashNav current={current}/>} account={<><Link href="/dashboard/change-password">Ganti kata sandi</Link><Link href="/dashboard/settings">Pengaturan akun</Link><ActionForm path="/api/auth/logout" label="Keluar" logout/></>}><div className="cash-customer"><CashSubnav current={current}/>{children}</div></DashboardShell>;}
