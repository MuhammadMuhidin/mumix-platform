import {db} from "@/shared/db";
import {storageReady} from "@/shared/storage";
export async function GET(){
 try{
  await Promise.all((["control","tenant"] as const).map(async boundary=>{
   let row:{safe:boolean}|undefined;
   try{
    [row]=await db(boundary).$queryRaw<{safe:boolean}[]>`SELECT (rolname=${"order_"+boundary} AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole
    AND to_regprocedure('public.principal(text)') IS NOT NULL AND to_regprocedure('public.confirm_checkout(uuid,uuid,uuid,text,uuid,uuid,bigint)') IS NOT NULL
    AND to_regprocedure('public.reconcile_received_payment(uuid,uuid,uuid,uuid,bigint,text)') IS NOT NULL
    AND to_regprocedure('public.reconcile_no_payment(uuid,uuid,uuid,uuid,text)') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.orders'::regclass AND tgname='bind_collection_attempt' AND tgenabled='O')
    AND to_regprocedure('public.remove_catalog_entry(text,text,uuid)') IS NOT NULL
    AND to_regprocedure('public.prune_order_security_state()') IS NOT NULL
    AND NOT has_table_privilege(current_user,'public.orders','TRIGGER')
    AND NOT has_column_privilege(current_user,'public.orders','status','UPDATE')
    AND CASE WHEN ${boundary}::text='control' THEN NOT has_table_privilege(current_user,'public.orders','SELECT') AND NOT has_table_privilege(current_user,'public.order_lines','SELECT') ELSE NOT has_column_privilege(current_user,'public.accounts','password_hash','SELECT') AND NOT has_table_privilege(current_user,'public.subscriptions','SELECT') AND has_function_privilege(current_user,'public.start_payment(uuid,uuid,uuid,text,int,uuid)','EXECUTE') END) AS safe FROM pg_roles WHERE rolname=current_user`;
   }catch{
    console.error(`Order readiness: database ${boundary} query failed`);
    throw Error("Database unavailable");
   }
   if(!row?.safe){
    console.error(`Order readiness: database ${boundary} security checks failed`);
    throw Error("Database security checks failed");
   }
  }));
  try{await storageReady();}catch{
   console.error("Order readiness: storage check failed");
   throw Error("Storage unavailable");
  }
  return Response.json({status:"ok"},{headers:{"Cache-Control":"no-store"}});
 }catch{return Response.json({status:"unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
}
