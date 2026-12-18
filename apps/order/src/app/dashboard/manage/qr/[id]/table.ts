import {cache} from "react";
import {z} from "zod";
import {notFound,redirect} from "next/navigation";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {tenantTask} from "@/modules/auth/guards";

export const requireTable = cache(async (id: string) => {
 const a=await requirePage("OWNER");if(!a.entitled)redirect("/dashboard");
 if(!z.uuid().safeParse(id).success)notFound();
 const row=await tenantTask(await sessionToken("customer"),{owner:true},async(tx,actor)=>{
  const [r]=await tx.$queryRaw<{name:string;qr_token:string;slug:string;outlet:string}[]>`SELECT d.name,d.qr_token,o.slug,o.name AS outlet FROM dining_tables d JOIN outlets o ON o.id=d.tenant_id WHERE d.tenant_id=${actor.tenant_id}::uuid AND d.id=${id}::uuid AND d.active AND d.archived_at IS NULL AND d.qr_token IS NOT NULL`;
  return r;
 });
 if(!row)notFound();
 return row;
});
