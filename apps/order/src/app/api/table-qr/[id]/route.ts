import {sessionToken} from "@/shared/page-auth";
import {tenantTask} from "@/modules/auth/guards";
import {qrSvg} from "@/modules/table/qr";
import {config} from "@/shared/config";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const {id}=await params;
  if(!/^[0-9a-f-]{36}$/i.test(id))throw Error();
  const svg=await tenantTask(await sessionToken("customer"),{owner:true},async(tx,a)=>{
   if(!a.entitled)throw Error();
   const [r]=await tx.$queryRaw<{slug:string;qr_token:string}[]>`SELECT o.slug,d.qr_token FROM dining_tables d JOIN outlets o ON o.id=d.tenant_id WHERE d.tenant_id=${a.tenant_id}::uuid AND d.id=${id}::uuid AND d.active AND d.archived_at IS NULL AND d.qr_token IS NOT NULL`;
   if(!r)throw Error();
   return qrSvg(config().APP_ORIGIN+"/"+r.slug+"/t/"+r.qr_token);
  });
  return new Response(svg,{headers:{"Content-Type":"image/svg+xml","Content-Disposition":"attachment; filename=meja-qr.svg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return new Response("Tidak tersedia.",{status:404});}
}
