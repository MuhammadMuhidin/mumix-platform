import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {sessionDashboard} from "@/shared/page-auth";
import {SESSION} from "@/modules/auth/secrets";
import {totpStatus} from "@/modules/auth/admin-totp";
import {CashAdminWorkspace} from "../workspace";
import TotpSettings from "./settings";
import "../admin.css";
export const dynamic="force-dynamic";
export default async function SecurityPage(){
 const destination=await sessionDashboard();if(destination!=="/admin")redirect(destination??"/login");
 const status=await totpStatus((await cookies()).get(SESSION)?.value);
 return <CashAdminWorkspace><TotpSettings enabled={status.enabled} keyConfigured={status.keyConfigured}/></CashAdminWorkspace>;
}
