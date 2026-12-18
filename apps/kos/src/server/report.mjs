import {tenantTask,HttpError} from './db.mjs';
import {z,parse} from './input.mjs';

export async function report(raw,input){
 const x=parse(z.strictObject({from:z.iso.date(),to:z.iso.date(),kind:z.enum(["operations","finance","deposits"])}).refine(v=>Date.parse(v.to)>Date.parse(v.from)&&Date.parse(v.to)-Date.parse(v.from)<=366*86400000),input);
 return tenantTask(raw,{owner:x.kind==='finance'||x.kind==='deposits'},async(c,a)=>{
  const o=(await c.query("SELECT name,timezone,($2::date::timestamp AT TIME ZONE timezone) AS start,($3::date::timestamp AT TIME ZONE timezone) AS finish FROM outlets WHERE id=$1",[a.tenant_id,x.from,x.to])).rows[0];
  if(!o)throw new HttpError(404,'Tidak tersedia.');
  const date=v=>v?new Date(v).toLocaleString('id-ID',{timeZone:o.timezone,dateStyle:'medium',timeStyle:'short'}):'';
  const method=v=>({cash:'Tunai',bank:'Transfer',qris:'QRIS'})[v]??v;
  async function rows(sql){const r=await c.query(sql+' LIMIT 4801',[a.tenant_id,o.start,o.finish]);if(r.rows.length>4800)throw new HttpError(422,'Perkecil periode laporan.');return r.rows;}
  let title,columns,data,summary;
  switch(x.kind){ case 'operations':{const list=await rows("SELECT i.id,r.name,i.due_on::text,i.ends_on::text,i.rent,coalesce((SELECT sum(amount) FROM rent_charges c WHERE c.tenant_id=i.tenant_id AND c.invoice_id=i.id),0) AS charges,coalesce((SELECT sum(amount) FROM rent_payments p WHERE p.tenant_id=i.tenant_id AND p.invoice_id=i.id),0) AS paid FROM rent_invoices i JOIN leases l ON l.tenant_id=i.tenant_id AND l.id=i.lease_id JOIN rooms r ON r.tenant_id=l.tenant_id AND r.id=l.room_id JOIN outlets o ON o.id=i.tenant_id WHERE i.tenant_id=$1 AND i.due_on>=($2::timestamptz AT TIME ZONE o.timezone)::date AND i.due_on<($3::timestamptz AT TIME ZONE o.timezone)::date ORDER BY i.due_on,i.id");title="Laporan tagihan sewa";columns=["Nomor","Kamar","Jatuh tempo","Akhir periode","Sewa (Rp)","Biaya (Rp)","Dibayar (Rp)","Sisa (Rp)"];data=list.map(r=>{return [r.id,r.name,r.due_on,r.ends_on,String(r.rent),String(r.charges),String(r.paid),String(BigInt(r.rent)+BigInt(r.charges)-BigInt(r.paid))];});summary=[['Jumlah data',data.length]];break;}
 case 'finance':{const list=await rows("SELECT created_at,invoice_id,method,amount FROM rent_payments WHERE tenant_id=$1 AND created_at>=$2 AND created_at<$3 ORDER BY created_at,id");title="Laporan pembayaran sewa";columns=["Waktu","Nomor tagihan","Metode","Nominal (Rp)"];data=list.map(r=>{return [date(r.created_at),r.invoice_id,method(r.method),String(r.amount)];});summary=[['Jumlah data',data.length],['Total diterima (Rp)',String(list.reduce((s,r)=>s+BigInt(r.amount),0n))]];break;}
 case 'deposits':{const list=await rows("SELECT created_at,lease_id,direction,amount,note FROM deposit_entries WHERE tenant_id=$1 AND created_at>=$2 AND created_at<$3 ORDER BY created_at,id");title="Laporan deposit";columns=["Waktu","Nomor sewa","Jenis","Nominal (Rp)","Keterangan"];data=list.map(r=>{return [date(r.created_at),r.lease_id,r.direction==='received'?'Penerimaan':'Pengembalian',String(r.amount),r.note];});summary=[['Jumlah data',data.length],['Deposit diterima (Rp)',String(list.filter(r=>r.direction==='received').reduce((s,r)=>s+BigInt(r.amount),0n))],['Deposit dikembalikan (Rp)',String(list.filter(r=>r.direction==='returned').reduce((s,r)=>s+BigInt(r.amount),0n))]];break;}
default:throw new HttpError(400,'Jenis laporan tidak tersedia.');}
  return {tenant:o.name,timezone:o.timezone,from:x.from,to:x.to,asOf:new Date().toISOString(),title,columns,rows:data,summary};
 });
}
