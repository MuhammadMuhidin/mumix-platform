import {AccessDenied} from "@/modules/auth/guards";
import {sessionToken} from "@/shared/page-auth";
import {adminHistory} from "@/modules/customer-admin/read";
import {csvCell} from "@/modules/customer-admin/reporting";
export async function GET(request:Request){
 const url=new URL(request.url);
 try{
  const result=await adminHistory(await sessionToken("admin"),url.searchParams.get("q"),url.searchParams.get("month"),1,true);
  const date=(d:Date)=>d.toLocaleString("id-ID",{timeZone:"Asia/Jakarta"});
  const rows=[["Pelanggan","Slug","Paket","Nominal (Rp)","Dicatat (WIB)","Mulai (WIB)","Berakhir (WIB)"],...result.rows.map(h=>[h.tenant.name,h.tenant.slug,h.plan_name,h.price,date(h.created_at),date(h.starts_at),date(h.ends_at)])];
  return new Response("\ufeff"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="order-langganan-'+result.month+'.csv"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch(e){return new Response(e instanceof AccessDenied?"Akses tidak tersedia.":e instanceof RangeError?"Persempit pencarian ekspor.":"Ekspor gagal.",{status:e instanceof AccessDenied?403:e instanceof RangeError?413:500,headers:{"Cache-Control":"no-store"}});}
}
