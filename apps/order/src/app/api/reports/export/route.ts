import {sessionToken} from "@/shared/page-auth";
import {report} from "@/modules/report/service";
import {workbook} from "@/modules/report/xlsx";
export async function GET(request:Request){
 try{
  const q=new URL(request.url).searchParams;
  const data=await report(await sessionToken("customer"),{from:q.get("from")??"",to:q.get("to")??"",cashier:q.get("cashier")??undefined,method:q.get("method")??undefined},true);
  const rows=[["Nomor","Waktu lokal","Meja","Kasir","Metode","Subtotal","Layanan","Pajak","Total"],...data.rows.map(r=>[r.number.toString().padStart(3,"0"),r.date,r.table_name,r.cashier,r.method_name,r.subtotal,r.service_fee,r.tax,r.total])];
  const file=workbook(rows);
  return new Response(new Uint8Array(file),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":"attachment; filename=penjualan.xlsx","Cache-Control":"private, no-store"}});
 }catch{return new Response("Ekspor tidak tersedia. Periksa akses dan rentang maksimal 366 hari/5000 transaksi.",{status:400});}
}
