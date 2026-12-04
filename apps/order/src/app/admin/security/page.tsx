import {requirePage,sessionToken} from "@/shared/page-auth";
import {totpStatus} from "@/modules/auth/admin-totp";
import TotpSettings from "./settings";
export const dynamic="force-dynamic";
export default async function SecurityPage(){
 await requirePage("ADMIN");const status=await totpStatus(await sessionToken());
 return <TotpSettings enabled={status.enabled} keyConfigured={status.keyConfigured}/>;
}
