import {db} from "@/shared/db";
import {storageReady} from "@/shared/storage";
export async function GET(){
 try{
  await Promise.all((["control","tenant"] as const).map(async boundary=>{
   const [row]=await db(boundary).$queryRaw<{safe:boolean}[]>`SELECT (rolname=${"order_"+boundary} AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole
    AND to_regprocedure('public.principal(text)') IS NOT NULL AND to_regprocedure('public.confirm_checkout(uuid,uuid,uuid,text,uuid,uuid,bigint)') IS NOT NULL
    AND to_regprocedure('public.reconcile_received_payment(uuid,uuid,uuid,uuid,bigint,text)') IS NOT NULL
    AND NOT has_table_privilege(current_user,'public.orders','TRIGGER')) AS safe FROM pg_roles WHERE rolname=current_user`;
   if(!row?.safe)throw Error();
  }));
  await storageReady();
  return Response.json({status:"ok"},{headers:{"Cache-Control":"no-store"}});
 }catch{return Response.json({status:"unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
}
