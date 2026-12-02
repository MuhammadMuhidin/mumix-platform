import {HttpError} from './db.mjs';
import {openRange} from '../domain/availability.mjs';
import {formatScheduleConflict} from '../domain/operating-calendar.mjs';
import {profile} from '../domain/config.mjs';
const active="('held','proof_pending','approval_pending','correction','confirmed','checked_in')";
const rows=async(c,sql,args)=>(await c.query(sql,args)).rows;
const count=async(c,sql,args)=>Number((await rows(c,sql,args))[0].n);
const fact=(label,count,names=[])=>({label,count,names:names.slice(0,8)});
const result=(blocks=[],warnings=[],facts=[])=>({decision:blocks.length?'BLOCK':warnings.length?'WARN':'ALLOW',blocks,warnings,facts});
const names=a=>a.slice(0,8).map(x=>x.name).join(', ')+(a.length>8?' dan '+(a.length-8)+' lainnya':'');
export function enforceImpact(impact,confirmPreviousPayment=false){if(impact.decision==='BLOCK')throw new HttpError(409,impact.blocks.join(' '));if(impact.requiresPaymentContinuity&&confirmPreviousPayment!==true)throw new HttpError(409,'Konfirmasi bahwa rekening atau QRIS lama tetap dapat menerima pembayaran hingga reservasi terkait selesai. Jika tidak, selesaikan reservasi terlebih dahulu.');}
async function requireRow(c,table,t,id,extra=''){
 const r=(await rows(c,'SELECT * FROM '+table+' WHERE tenant_id=$1 AND id=$2 '+extra,[t,id]))[0];
 if(!r)throw new HttpError(404,'Data tidak ditemukan');return r;
}
async function bookings(c,t,kind,id){
 const where=kind==='service'?'b.service_id=$2':kind==='method'?"b.snapshot->'method'->>'id'=$2::text":'EXISTS(SELECT 1 FROM allocations a WHERE a.tenant_id=b.tenant_id AND a.booking_id=b.id AND a.'+(kind==='resource'?'resource_id':'session_id')+'=$2 AND a.active)';
 return count(c,'SELECT count(*)::int n FROM bookings b WHERE b.tenant_id=$1 AND b.status IN '+active+' AND '+where,[t,id]);
}
async function activeSessions(c,t,kind,id){
 return count(c,'SELECT count(*)::int n FROM service_sessions ss WHERE ss.tenant_id=$1 AND ss.active AND ss.ends_at>now() AND '+(kind==='service'?'ss.service_id=$2':'EXISTS(SELECT 1 FROM session_resources sr WHERE sr.tenant_id=ss.tenant_id AND sr.session_id=ss.id AND sr.resource_id=$2 AND sr.ends_at>now())'),[t,id]);
}
const paid="s.payment_mode<>'onsite' AND (s.price>0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(s.config->'rates','[]'::jsonb)) r WHERE (r->>'amount')::bigint>0))";
async function paymentServices(c,t){return rows(c,'SELECT s.name FROM services s WHERE s.tenant_id=$1 AND s.active AND '+paid+' ORDER BY s.name',[t]);}
async function linkedServices(c,t,id){
 return rows(c,`SELECT s.id,s.name,s.min_participants,
 EXISTS(SELECT 1 FROM service_resources g WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id AND g.resource_id=$2
 AND NOT EXISTS(SELECT 1 FROM service_resources h JOIN resources r ON r.tenant_id=h.tenant_id AND r.id=h.resource_id
 WHERE h.tenant_id=g.tenant_id AND h.service_id=g.service_id AND h.group_key=g.group_key AND h.resource_id<>$2 AND r.active)) AS loses_group
 FROM services s WHERE s.tenant_id=$1 AND s.active AND EXISTS(SELECT 1 FROM service_resources g WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id AND g.resource_id=$2) ORDER BY s.name`,[t,id]);
}
async function usableOther(c,t,id){return count(c,`SELECT count(*)::int n FROM services s WHERE s.tenant_id=$1 AND s.id<>$2 AND s.active AND EXISTS(SELECT 1 FROM service_resources g WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id) AND NOT EXISTS(SELECT 1 FROM service_resources g JOIN resources r ON r.tenant_id=g.tenant_id AND r.id=g.resource_id WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id GROUP BY g.group_key HAVING count(*) FILTER(WHERE r.active)=0)`,[t,id]);}
async function masterImpact(c,t,v){
 const item=await requireRow(c,{service:'services',resource:'resources',method:'payment_methods'}[v.kind],t.id,v.id),blocks=[],warnings=[],facts=[];
 if(v.operation==='activate'){
  if(v.kind==='service'){
   const groups=await count(c,'SELECT count(*)::int n FROM service_resources WHERE tenant_id=$1 AND service_id=$2',[t.id,v.id]);
   const missing=await count(c,`SELECT count(*)::int n FROM (SELECT g.group_key FROM service_resources g JOIN resources r ON r.tenant_id=g.tenant_id AND r.id=g.resource_id WHERE g.tenant_id=$1 AND g.service_id=$2 GROUP BY g.group_key HAVING count(*) FILTER(WHERE r.active)=0) x`,[t.id,v.id]);
   if(!groups||missing)blocks.push('Lengkapi sumber daya aktif pada setiap kelompok wajib.');
   const low=await count(c,"SELECT count(*)::int n FROM service_resources g JOIN resources r ON r.tenant_id=g.tenant_id AND r.id=g.resource_id WHERE g.tenant_id=$1 AND g.service_id=$2 AND r.active AND r.kind='shared' AND r.capacity<$3",[t.id,v.id,item.min_participants]);if(low)blocks.push('Kapasitas sumber daya bersama kurang dari minimum peserta layanan.');
   if(item.payment_mode!=='onsite'&&(Number(item.price)>0||item.config?.rates?.some(r=>Number(r.amount)>0))&&!await count(c,'SELECT count(*)::int n FROM payment_methods WHERE tenant_id=$1 AND active',[t.id]))blocks.push('Tambahkan metode pembayaran aktif terlebih dahulu.');
  }
  return result(blocks,warnings,facts);
 }
 const b=await bookings(c,t.id,v.kind,v.id);facts.push(fact('Reservasi aktif',b));
 if(v.kind!=='method'){
  const s=await activeSessions(c,t.id,v.kind,v.id);facts.push(fact('Sesi aktif',s));
  if(b)blocks.push(b+' reservasi aktif masih terkait. Selesaikan terlebih dahulu.');
  if(s)blocks.push(s+' sesi aktif masih terkait. Nonaktifkan sesi terlebih dahulu.');
 }
 if(v.kind==='resource'){
  const linked=await linkedServices(c,t.id,v.id),lost=linked.filter(s=>s.loses_group),remaining=linked.filter(s=>!s.loses_group);
  facts.push(fact('Layanan kehilangan sumber daya wajib',lost.length,lost.map(s=>s.name)),fact('Layanan dengan alternatif',remaining.length,remaining.map(s=>s.name)));
  if(item.active&&lost.length)blocks.push('Layanan tanpa pengganti: '+names(lost)+'. Atur sumber daya pengganti terlebih dahulu.');
  if(item.active&&remaining.length)warnings.push('Pilihan sumber daya berkurang untuk '+remaining.length+' layanan.');
 }
 if(v.kind==='service'&&item.active&&t.publication==='live'){
  const other=await usableOther(c,t.id,v.id);facts.push(fact('Layanan lain siap dipesan',other));
  if(!other)blocks.push('Ini layanan terakhir yang siap dipesan. Jeda publikasi atau siapkan layanan pengganti.');
 }
 if(v.kind==='method'){
  const linked=await paymentServices(c,t.id),other=await count(c,'SELECT count(*)::int n FROM payment_methods WHERE tenant_id=$1 AND id<>$2 AND active',[t.id,v.id]);
  facts.push(fact('Layanan membutuhkan pembayaran di muka',linked.length,linked.map(s=>s.name)),fact('Metode pembayaran pengganti',other));
  if(v.operation==='delete')blocks.push('Metode pembayaran hanya dapat dinonaktifkan.');
  if(item.active&&linked.length&&!other)blocks.push('Metode pembayaran terakhir diperlukan oleh '+names(linked)+'. Tambahkan pengganti terlebih dahulu.');
  if(b)warnings.push('Reservasi lama memakai informasi pembayaran sebelumnya. Pastikan metode lama tetap dapat menerima pembayaran.');
 }
 if(v.operation==='delete'&&v.kind!=='method'){
  const history=v.kind==='service'?await count(c,'SELECT count(*)::int n FROM bookings WHERE tenant_id=$1 AND service_id=$2',[t.id,v.id]):await count(c,'SELECT count(*)::int n FROM allocations WHERE tenant_id=$1 AND resource_id=$2',[t.id,v.id]);
  const refs=v.kind==='service'?await count(c,'SELECT count(*)::int n FROM service_sessions WHERE tenant_id=$1 AND service_id=$2',[t.id,v.id]):await count(c,`SELECT (SELECT count(*) FROM session_resources WHERE tenant_id=$1 AND resource_id=$2)+(SELECT count(*) FROM service_resources WHERE tenant_id=$1 AND resource_id=$2)+(SELECT count(*) FROM blocks WHERE tenant_id=$1 AND resource_id=$2) AS n`,[t.id,v.id]);
  facts.push(fact('Histori reservasi atau alokasi',history),fact('Referensi jadwal atau layanan',refs));
  if(history||refs)blocks.push('Data memiliki histori atau masih digunakan. Gunakan penonaktifan, bukan penghapusan.');
 }
 return {...result(blocks,warnings,facts),requiresPaymentContinuity:v.kind==='method'&&b>0&&v.operation==='deactivate'};
}
export async function sessionImpact(c,t,id){
 await requireRow(c,'service_sessions',t.id,id);const b=await count(c,'SELECT count(DISTINCT booking_id)::int n FROM allocations WHERE tenant_id=$1 AND session_id=$2 AND active AND ends_at>now()',[t.id,id]);
 return result(b?[b+' reservasi aktif masih menggunakan sesi. Selesaikan terlebih dahulu.']:[],[],[fact('Reservasi aktif',b)]);
}
export async function catalogImpact(c,t,cmd){
 if(cmd.action==='master_state')return masterImpact(c,t,cmd.data);
 if(cmd.action==='profile'){
  const v=cmd.data,blocks=[],facts=[];
  if(t.published_at&&t.slug!==v.slug)blocks.push('Slug terkunci.');
  if(t.timezone!==v.timezone||JSON.stringify(t.config.schedule)!==JSON.stringify(v.schedule)){
   const reservations=await rows(c,`SELECT DISTINCT b.id,a.starts_at,a.ends_at FROM bookings b JOIN allocations a ON a.tenant_id=b.tenant_id AND a.booking_id=b.id WHERE b.tenant_id=$1 AND b.status IN ${active} AND a.active AND a.ends_at>now()`,[t.id]);
   const b=new Set(reservations.filter(x=>t.timezone!==v.timezone||!openRange(+new Date(x.starts_at),+new Date(x.ends_at),v.timezone,v.schedule)).map(x=>x.id)).size;
   const sessions=await rows(c,'SELECT DISTINCT ss.id,s.name,sr.starts_at,sr.ends_at FROM service_sessions ss JOIN session_resources sr ON sr.tenant_id=ss.tenant_id AND sr.session_id=ss.id JOIN services s ON s.tenant_id=ss.tenant_id AND s.id=ss.service_id WHERE ss.tenant_id=$1 AND ss.active AND ss.ends_at>now() ORDER BY sr.starts_at',[t.id]);
   const conflicts=sessions.filter(x=>!openRange(+new Date(x.starts_at),+new Date(x.ends_at),v.timezone,v.schedule));
   const unique=[...new Map(conflicts.map(x=>[x.id,x])).values()];
   facts.push(fact('Reservasi aktif',b),fact('Sesi berbenturan',unique.length,unique.map(x=>x.name)));
   if(t.published_at&&b)blocks.push('Jam operasional atau zona waktu baru berdampak pada '+b+' reservasi aktif. Selesaikan atau ubah jadwal terkait terlebih dahulu.');
   if(unique.length){const x=unique[0];blocks.push('Jam operasional baru berbenturan dengan sesi '+x.name+' ('+formatScheduleConflict(x.starts_at,x.ends_at,v.timezone)+'). Nonaktifkan sesi tersebut terlebih dahulu.');}
  }
  return result(blocks,[],facts);
 }
 if(cmd.action==='block'){
  const v=cmd.data;if(v.resourceId)await requireRow(c,'resources',t.id,v.resourceId);
  const args=[t.id,v.resourceId,v.start,v.end];
  const b=await count(c,'SELECT count(DISTINCT booking_id)::int n FROM allocations WHERE tenant_id=$1 AND active AND ($2::uuid IS NULL OR resource_id=$2) AND starts_at<$4 AND ends_at>$3',args);
  const s=await rows(c,'SELECT DISTINCT ss.id,s.name FROM session_resources sr JOIN service_sessions ss ON ss.tenant_id=sr.tenant_id AND ss.id=sr.session_id JOIN services s ON s.tenant_id=ss.tenant_id AND s.id=ss.service_id WHERE sr.tenant_id=$1 AND ss.active AND ($2::uuid IS NULL OR sr.resource_id=$2) AND sr.starts_at<$4 AND sr.ends_at>$3 ORDER BY s.name',args);
  return result([...(b?[b+' reservasi aktif berbenturan dengan blokir. Selesaikan reservasi atau pilih waktu lain.']:[]),...(s.length?['Blokir berbenturan dengan '+s.length+' sesi: '+names(s)+'. Nonaktifkan sesi atau pilih waktu lain.']:[])],[],[fact('Reservasi berbenturan',b),fact('Sesi berbenturan',s.length,s.map(x=>x.name))]);
 }
 if(cmd.action==='staff_reset'){
  await requireRow(c,'accounts',t.id,cmd.id,"AND role='staff'");
  const sessions=await count(c,'SELECT count(*)::int n FROM sessions WHERE account_id=$1 AND expires_at>now()',[cmd.id]);
  return result([],['Sesi login staf akan dicabut.'],[fact('Sesi login aktif',sessions)]);
 }
 if(cmd.action==='staff_state'){
  const v=cmd.data;await requireRow(c,'accounts',t.id,v.id,"AND role='staff'");
  const staff=await count(c,"SELECT count(*)::int n FROM accounts WHERE tenant_id=$1 AND role='staff' AND active AND id<>$2",[t.id,v.id]);
  const sessions=await count(c,'SELECT count(*)::int n FROM sessions WHERE account_id=$1 AND expires_at>now()',[v.id]);
  return result([],v.active?[]:[...(!staff?['Tidak ada staf aktif lain. Pemilik tetap dapat menjalankan operasional.']:[]),...(sessions?['Sesi login staf akan dicabut.']:[])],[fact('Staf aktif lain',staff),fact('Sesi login aktif',sessions)]);
 }
 if(cmd.action==='publication'){
  const b=await count(c,'SELECT count(*)::int n FROM bookings WHERE tenant_id=$1 AND status IN '+active,[t.id]);
  const blocks=[];
  if(cmd.state==='paused'&&!t.published_at)blocks.push('Belum dipublikasikan.');
  if(cmd.state==='live'){
   if(!profile.safeParse({slug:t.slug,name:t.name,timezone:t.timezone,...t.config}).success)blocks.push('Lengkapi profil.');
   const usable=await count(c,`SELECT count(*)::int n FROM services s WHERE s.tenant_id=$1 AND s.active AND EXISTS(SELECT 1 FROM service_resources g WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id) AND NOT EXISTS(SELECT 1 FROM service_resources g JOIN resources r ON r.tenant_id=g.tenant_id AND r.id=g.resource_id WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id GROUP BY g.group_key HAVING count(*) FILTER(WHERE r.active)=0)`,[t.id]);
   if(!usable)blocks.push('Belum ada layanan dengan sumber daya aktif.');
   if((await paymentServices(c,t.id)).length&&!await count(c,'SELECT count(*)::int n FROM payment_methods WHERE tenant_id=$1 AND active',[t.id]))blocks.push('Lengkapi metode pembayaran.');
  }
  return result(blocks,cmd.state==='paused'?['Reservasi publik baru dihentikan; reservasi lama tetap berjalan.']:[],[fact('Reservasi aktif',b)]);
 }
 if(cmd.action==='unblock'){await requireRow(c,'blocks',t.id,cmd.id);return result([],['Waktu dapat kembali tersedia mengikuti aturan jadwal dan kapasitas.']);}
 if(cmd.action==='asset_hide'){await requireRow(c,'media_assets',t.id,cmd.id,"AND purpose<>'qris' AND active");return result();}
 if(cmd.action==='resource'&&cmd.data.id){
  const v=cmd.data,old=await requireRow(c,'resources',t.id,v.id),linked=await linkedServices(c,t.id,v.id),b=await bookings(c,t.id,'resource',v.id),s=await activeSessions(c,t.id,'resource',v.id),blocks=[];
  if(b)blocks.push(b+' reservasi aktif masih terkait.');if(s)blocks.push(s+' sesi aktif masih terkait.');
  if(old.kind!==v.kind&&linked.length)blocks.push('Jenis sumber daya masih digunakan oleh '+names(linked)+'. Ubah hubungan layanan terlebih dahulu.');
  const invalid=linked.filter(x=>v.kind==='shared'&&Number(v.capacity)<x.min_participants);
  if(invalid.length&&Number(v.capacity)<old.capacity)blocks.push('Kapasitas di bawah minimum peserta layanan: '+names(invalid)+'.');
  return result(blocks,[],[fact('Reservasi aktif',b),fact('Sesi aktif',s),fact('Layanan terkait',linked.length,linked.map(x=>x.name))]);
 }
 if(cmd.action==='service'&&cmd.data.id){
  const v=cmd.data,item=await requireRow(c,'services',t.id,v.id),b=await bookings(c,t.id,'service',v.id),s=await activeSessions(c,t.id,'service',v.id),blocks=[];
  if(b)blocks.push(b+' reservasi aktif masih terkait.');if(s)blocks.push(s+' sesi aktif masih terkait.');
  const low=await count(c,"SELECT count(*)::int n FROM resources WHERE tenant_id=$1 AND id=ANY($2::uuid[]) AND active AND kind='shared' AND capacity<$3",[t.id,v.groups.flatMap(g=>g.resources),v.minParticipants]);
  if(low)blocks.push('Kapasitas sumber daya bersama kurang dari minimum peserta layanan.');
  if(item.active&&t.publication==='live'&&v.paymentMode!=='onsite'&&(Number(v.price)>0||v.config.rates.some(r=>Number(r.amount)>0))&&!await count(c,'SELECT count(*)::int n FROM payment_methods WHERE tenant_id=$1 AND active',[t.id]))blocks.push('Tambahkan metode pembayaran aktif sebelum mengubah layanan.');
  return result(blocks,[],[fact('Reservasi aktif',b),fact('Sesi aktif',s)]);
 }
 if(cmd.action==='payment_method'&&cmd.data.id){
  const v=cmd.data;await requireRow(c,'payment_methods',t.id,v.id);const b=await bookings(c,t.id,'method',v.id);
  return {...result([],b?['Reservasi lama menggunakan tujuan pembayaran sebelumnya. Jangan hentikan rekening atau QRIS lama sampai transaksi selesai.']:[],[fact('Reservasi aktif dengan metode ini',b)]),requiresPaymentContinuity:b>0};
 }
 return result();
}
export async function adminImpact(c,x,t=null){
 if(x.action==='update_package'&&!x.active){
  const customers=await count(c,`SELECT count(DISTINCT s.tenant_id)::int n FROM subscriptions s JOIN tenants t ON t.id=s.tenant_id WHERE s.package_id=$1 AND s.end_at>now() AND t.expires_at>now() AND t.suspension<>'blocked'`,[x.id]);
  const other=await count(c,'SELECT count(*)::int n FROM packages WHERE active AND id<>$1',[x.id]);
  return result([],['Paket tidak dapat dibeli atau diperpanjang. Langganan yang sudah dibayar tetap berlaku.',...(!other?['Tidak ada paket aktif lain; pembelian paket baru tidak tersedia.']:[])],[fact('Pelanggan dengan langganan berjalan atau terjadwal',customers),fact('Paket aktif lain',other)]);
 }
 if(x.action==='reset_owner'){
  const owner=(await rows(c,"SELECT id FROM accounts WHERE tenant_id=$1 AND role='owner'",[t.id]))[0];if(!owner)throw new HttpError(404,'Pemilik tidak ditemukan');
  const sessions=await count(c,'SELECT count(*)::int n FROM sessions WHERE account_id=$1 AND expires_at>now()',[owner.id]);
  return result([],['Sesi login pemilik akan dicabut.'],[fact('Sesi login aktif',sessions)]);
 }
 if(x.action==='suspend'){
  const b=await count(c,'SELECT count(*)::int n FROM bookings WHERE tenant_id=$1 AND status IN '+active,[t.id]);
  const proofs=await count(c,"SELECT count(*)::int n FROM payment_proofs WHERE tenant_id=$1 AND status IN ('pending_scan','pending')",[t.id]);
  const refunds=await count(c,"SELECT count(*)::int n FROM refund_obligations WHERE tenant_id=$1 AND state='due'",[t.id]);
  const unpaid=await count(c,`SELECT count(*)::int n FROM bookings b WHERE b.tenant_id=$1 AND b.status='completed' AND b.total>coalesce((SELECT sum(CASE WHEN l.kind='receipt' THEN l.amount ELSE -l.amount END) FROM ledger l WHERE l.tenant_id=b.tenant_id AND l.booking_id=b.id),0)`,[t.id]);
  const blocks=x.state==='blocked'&&(b||proofs||refunds||unpaid)?['Masih ada '+b+' reservasi aktif, '+proofs+' bukti menunggu, '+refunds+' refund dan '+unpaid+' transaksi belum lunas. Gunakan status Terbatas hingga kewajiban selesai.']:[];
  return result(blocks,x.state==='limited'?['Reservasi baru dan konfigurasi dihentikan. Penyelesaian transaksi tetap tersedia.']:[],[fact('Reservasi aktif',b),fact('Bukti pembayaran menunggu',proofs),fact('Refund belum selesai',refunds),fact('Transaksi selesai belum lunas',unpaid)]);
 }
 return result();
}
