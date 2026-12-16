import {tenantTask,HttpError} from './db.mjs';
import {z,parse} from './input.mjs';

export async function report(raw,input){
 const x=parse(z.strictObject({from:z.iso.date(),to:z.iso.date(),kind:z.enum(["operations","finance"])}).refine(v=>Date.parse(v.to)>Date.parse(v.from)&&Date.parse(v.to)-Date.parse(v.from)<=366*86400000),input);
 return tenantTask(raw,{owner:x.kind==='finance'||x.kind==='deposits'},async(c,a)=>{
  const o=(await c.query("SELECT name,timezone,($2::date::timestamp AT TIME ZONE timezone) AS start,($3::date::timestamp AT TIME ZONE timezone) AS finish FROM outlets WHERE id=$1",[a.tenant_id,x.from,x.to])).rows[0];
  if(!o)throw new HttpError(404,'Tidak tersedia.');
  const date=v=>v?new Date(v).toLocaleString('id-ID',{timeZone:o.timezone,dateStyle:'medium',timeStyle:'short'}):'';
  const method=v=>({cash:'Tunai',bank:'Transfer',qris:'QRIS'})[v]??v;
  async function rows(sql){const r=await c.query(sql+' LIMIT 4801',[a.tenant_id,o.start,o.finish]);if(r.rows.length>4800)throw new HttpError(422,'Perkecil periode laporan.');return r.rows;}
  let title,columns,data,summary;
  switch(x.kind){ case 'operations':{const list=await rows("SELECT o.id,o.received_at,o.due_at,c.name,o.status,o.total,coalesce((SELECT sum(p.amount) FROM laundry_payments p WHERE p.tenant_id=o.tenant_id AND p.order_id=o.id),0) AS paid FROM laundry_orders o JOIN laundry_customers c ON c.tenant_id=o.tenant_id AND c.id=o.customer_id WHERE o.tenant_id=$1 AND o.received_at>=$2 AND o.received_at<$3 ORDER BY o.received_at,o.id");title="Laporan operasional";columns=["Nomor","Diterima","Estimasi","Pelanggan","Status","Total (Rp)","Dibayar (Rp)","Sisa (Rp)"];data=list.map(r=>{return [r.id,date(r.received_at),date(r.due_at),r.name,({received:'Diterima',processing:'Diproses',ready:'Siap diambil',collected:'Diambil'})[r.status],String(r.total),String(r.paid),String(BigInt(r.total)-BigInt(r.paid))];});summary=[['Jumlah data',data.length]];break;}
 case 'finance':{const list=await rows("SELECT received_at,order_id,method,reference,amount FROM laundry_payments WHERE tenant_id=$1 AND received_at>=$2 AND received_at<$3 ORDER BY received_at,id");title="Laporan pembayaran";columns=["Waktu","Nomor cucian","Metode","Referensi","Nominal (Rp)"];data=list.map(r=>{return [date(r.received_at),r.order_id,method(r.method),r.reference,String(r.amount)];});summary=[['Jumlah data',data.length],['Total diterima (Rp)',String(list.reduce((s,r)=>s+BigInt(r.amount),0n))]];break;}
default:throw new HttpError(400,'Jenis laporan tidak tersedia.');}
  return {tenant:o.name,timezone:o.timezone,from:x.from,to:x.to,asOf:new Date().toISOString(),title,columns,rows:data,summary};
 });
}
