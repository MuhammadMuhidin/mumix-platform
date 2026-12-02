import {reservationTerms,ledgerDocumentKind,ledgerDocumentTitle} from '../domain/reservation-policy.mjs';
import {z} from 'zod';
import {tx,HttpError,tenantLock} from './db.mjs';
import {assertAccess} from './tenant.mjs';
import {uuid,dateTime} from '../domain/config.mjs';
import {privateBooking} from './public.mjs';
import {reconcileTenant} from './reconcile.mjs';
const maxRows=4800;
const input=z.object({from:dateTime,to:dateTime,serviceId:uuid.nullable(),resourceId:uuid.nullable(),status:z.enum(['','waiting','held','proof_pending','approval_pending','correction','confirmed','checked_in','completed','cancelled','rejected','expired','no_show']),kind:z.enum(['operations','finance','customers'])}).strict().refine(x=>Date.parse(x.to)>Date.parse(x.from)&&Date.parse(x.to)-Date.parse(x.from)<=366*86400000);
const money=n=>BigInt(n).toLocaleString('id-ID');
const labels={held:'Menunggu konfirmasi',proof_pending:'Menunggu konfirmasi',approval_pending:'Menunggu konfirmasi',correction:'Menunggu konfirmasi',confirmed:'Terkonfirmasi',checked_in:'Berlangsung',completed:'Selesai',cancelled:'Dibatalkan',rejected:'Ditolak',expired:'Kedaluwarsa',no_show:'Tidak hadir'};
function bounded(rows){if(rows.length>maxRows)throw new HttpError(422,'Data melebihi batas laporan; perkecil periode atau gunakan filter');return rows;}
async function scope(c,a,kind){
 if(!a.tenant_id||!['owner','staff'].includes(a.role)||kind==='finance'&&a.role!=='owner')throw new HttpError(403,'Akses ditolak');
 const t=await tenantLock(c,a.tenant_id);
 if(!t)throw new HttpError(404,'Usaha tidak ditemukan');assertAccess(t,'read');return t;
}
export async function report(a,raw){
 const p=input.safeParse(raw);if(!p.success)throw new HttpError(400,'Filter laporan tidak valid');const x=p.data;
 return tx(async c=>{
 const t=await scope(c,a,x.kind);await reconcileTenant(c,t);const args=[t.id,x.from,x.to,x.serviceId,x.resourceId,x.status,maxRows+1];
 const filter="b.tenant_id=$1 AND ($4::uuid IS NULL OR b.service_id=$4) AND ($5::uuid IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements(b.snapshot->'allocations') al WHERE al->>'resourceId'=$5::text)) AND ($6='' OR b.status=$6 OR ($6='waiting' AND b.status IN ('held','proof_pending','approval_pending','correction')))";
 const date=v=>new Date(v).toLocaleString('id-ID',{timeZone:t.timezone,dateStyle:'medium',timeStyle:'short'});
 let columns,rows,summary,resourceUsage;
 if(x.kind==='finance'){
 const ledger=bounded((await c.query(`SELECT l.kind,l.amount,l.created_at,l.reference,l.method,b.id,b.snapshot->>'serviceName' AS service FROM ledger l JOIN bookings b ON b.tenant_id=l.tenant_id AND b.id=l.booking_id WHERE ${filter} AND l.created_at>=$2 AND l.created_at<$3 ORDER BY l.created_at,l.id LIMIT $7`,args)).rows);
 const receipts=ledger.filter(l=>l.kind==='receipt').reduce((n,l)=>n+BigInt(l.amount),0n),refunds=ledger.filter(l=>l.kind==='refund').reduce((n,l)=>n+BigInt(l.amount),0n);
 const outstanding=(await c.query(`SELECT coalesce(sum(greatest(0,b.total-coalesce((SELECT sum(CASE WHEN l.kind='receipt' THEN l.amount ELSE -l.amount END) FROM ledger l WHERE l.tenant_id=b.tenant_id AND l.booking_id=b.id),0))),0)::text AS n FROM bookings b WHERE ${filter} AND b.starts_at>=$2 AND b.starts_at<$3 AND b.status IN ('confirmed','checked_in','held','approval_pending','proof_pending','correction')`,args.slice(0,6))).rows[0].n;
 summary=[['Pembayaran diterima (Rp)',money(receipts)],['Dana dikembalikan (Rp)',money(refunds)],['Sisa pembayaran reservasi aktif (Rp)',money(outstanding)]];
 columns=['Waktu transaksi','Reservasi','Layanan','Jenis','Metode','Rupiah'];rows=ledger.map(l=>[date(l.created_at),l.id,l.service,l.kind==='receipt'?'Pembayaran':'Pengembalian',({manual:'Dicatat pengelola',cash:'Tunai',bank:'Transfer',qris:'QRIS'})[l.method]??l.method,Number(l.amount)]);
 }else{
 const b=bounded((await c.query(`SELECT b.id,b.status,b.starts_at,b.ends_at,b.customer_name,b.phone,b.participants,b.snapshot,b.service_id,b.source,b.checked_in_at,b.completed_at FROM bookings b WHERE ${filter} AND b.starts_at>=$2 AND b.starts_at<$3 ORDER BY b.starts_at,b.id LIMIT $7`,args)).rows);
 if(x.kind==='customers'){
 const by=new Map();for(const v of b){const k=v.phone,z=by.get(k)??{name:v.customer_name,phone:k,count:0,completed:0,noShow:0,last:v.starts_at};z.name=v.customer_name;z.count++;z.completed+=Number(v.status==='completed');z.noShow+=Number(v.status==='no_show');z.last=v.starts_at;by.set(k,z);}
 const groups=[...by.values()].sort((a,b)=>b.count-a.count||a.phone.localeCompare(b.phone));
 let amounts=new Map();
 if(a.role==='owner'){
 const q=await c.query(`SELECT b.phone,coalesce(sum(CASE WHEN l.kind='receipt' THEN l.amount ELSE -l.amount END),0)::text AS net FROM bookings b JOIN ledger l ON l.tenant_id=b.tenant_id AND l.booking_id=b.id WHERE ${filter} AND b.starts_at>=$2 AND b.starts_at<$3 GROUP BY b.phone`,args.slice(0,6));amounts=new Map(q.rows.map(v=>[v.phone,v.net]));
 }
 summary=[['Pelanggan unik',groups.length],['Pelanggan berulang',groups.filter(g=>g.count>1).length]];
 columns=['Nama terakhir','WhatsApp','Reservasi','Selesai','Tidak hadir','Jadwal terakhir',...(a.role==='owner'?['Pembayaran bersih (rupiah)']:[])];
 rows=groups.map(g=>[g.name,g.phone,g.count,g.completed,g.noShow,date(g.last),...(a.role==='owner'?[amounts.get(g.phone)??'0']:[])]);
 }else{
 const byService=new Map(),byResource=new Map();
 for(const v of b){if(!['confirmed','checked_in','completed'].includes(v.status))continue;const s=v.snapshot.serviceName;byService.set(s,(byService.get(s)??0)+1);
 for(const al of v.snapshot.allocations){const k=al.name,entry=byResource.get(k)??{count:0,minutes:0,attended:0,attendanceMinutes:0};entry.count++;entry.minutes+=(+v.ends_at-+v.starts_at)/60000;if(v.checked_in_at&&['checked_in','completed'].includes(v.status)){entry.attended++;entry.attendanceMinutes+=Math.max(0,Math.min(+v.ends_at,v.completed_at?+v.completed_at:Date.now())-Math.max(+v.starts_at,+v.checked_in_at))/60000;}byResource.set(k,entry);}}
 resourceUsage=[...byResource.entries()].slice(0,20).map(([name,v])=>({name,reservationCount:v.count,durationMinutes:v.minutes,attendedCount:v.attended,attendanceMinutes:Math.round(v.attendanceMinutes)}));
 summary=[['Total reservasi',b.length],['Selesai',b.filter(x=>x.status==='completed').length],['Hadir',b.filter(x=>['completed','checked_in'].includes(x.status)).length],['Tidak hadir',b.filter(x=>x.status==='no_show').length],['Jadwal berakhir belum selesai',b.filter(x=>['confirmed','checked_in','approval_pending','proof_pending','correction'].includes(x.status)&&+x.ends_at<=Date.now()).length],['Dibatalkan',b.filter(x=>x.status==='cancelled').length],...([...byService.entries()].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([k,n])=>['Layanan: '+k,n])),...resourceUsage.map(v=>['Penggunaan: '+v.name,v.reservationCount+' terjadwal ('+v.durationMinutes+' menit), '+v.attendedCount+' hadir ('+v.attendanceMinutes+' menit tercatat)'])];
 columns=['Nomor','Jadwal mulai','Jadwal selesai','Pengunjung','WhatsApp','Layanan','Sumber daya','Peserta','Status','Sumber'];
 rows=b.map(v=>[v.id,date(v.starts_at),date(v.ends_at),v.customer_name,v.phone,v.snapshot.serviceName,v.snapshot.allocations.map(al=>al.name).join(', '),v.participants,labels[v.status]??v.status,v.source]);
 }
 }
 return {title:x.kind==='finance'?'Laporan pembayaran':x.kind==='customers'?'Riwayat pelanggan':'Laporan operasional',tenant:t.name,timezone:t.timezone,from:date(x.from),to:date(x.to),asOf:new Date().toISOString(),summary,columns,rows,...(resourceUsage?{resourceUsage}:{})};
 });
}
export async function receipt(raw,id){
 return tx(async c=>{
 const {t,b}=await privateBooking(c,raw,{lock:true});
 const date=v=>new Date(v).toLocaleString('id-ID',{timeZone:b.snapshot.timezone,dateStyle:'medium',timeStyle:'short'});
 const duration=(+b.ends_at-+b.starts_at)/60000;
 const summary=[['Nomor reservasi',b.id],['Pengunjung',b.customer_name],['Layanan',b.snapshot.serviceName],['Sumber daya',b.snapshot.allocations.map(al=>al.name).join(', ')],['Jadwal',date(b.starts_at)+' – '+date(b.ends_at)],['Durasi', [Math.floor(duration/60)?Math.floor(duration/60)+' jam':'',duration%60?duration%60+' menit':''].filter(Boolean).join(' ')],['Peserta',b.participants],['Total reservasi (Rp)',b.total]];
 if(id==='booking'){if(!b.confirmed_at)throw new HttpError(409,'Bukti reservasi belum tersedia');return {title:'Bukti reservasi',tenant:t.name,timezone:b.snapshot.timezone,from:date(b.starts_at),to:date(b.ends_at),asOf:new Date().toISOString(),documentKind:'booking',summary:[...summary,['Dikonfirmasi pada',date(b.confirmed_at)],['Status',labels[b.status]??b.status],...reservationTerms(b.snapshot.policy,b.total).map(([label,value])=>[label,value])],columns:[],rows:[]};}
 if(!uuid.safeParse(id).success)throw new HttpError(404,'Kuitansi tidak ditemukan');
 const l=(await c.query('SELECT id,kind,amount,method,created_at,reference,evidence_id FROM ledger WHERE tenant_id=$1 AND booking_id=$2 AND id=$3',[t.id,b.id,id])).rows[0];if(!l)throw new HttpError(404,'Kuitansi tidak ditemukan');
 const kind=ledgerDocumentKind(l);
 return {title:ledgerDocumentTitle[kind],tenant:t.name,timezone:b.snapshot.timezone,from:date(l.created_at),to:date(l.created_at),asOf:new Date().toISOString(),documentKind:kind,summary:[...summary,['Nomor kuitansi',l.id],['Waktu transaksi',date(l.created_at)],['Nominal (Rp)',l.amount],['Metode',({manual:'Dicatat pengelola',cash:'Tunai',bank:'Transfer',qris:'QRIS'})[l.method]??l.method]],columns:[],rows:[]};
 });
}
