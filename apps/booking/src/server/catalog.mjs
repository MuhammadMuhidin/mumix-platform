import {z} from 'zod';
import {catalogImpact,enforceImpact} from './action-guard.mjs';
import {tx,tenantScope,HttpError,audit} from './db.mjs';
import {tenantWrite} from './tenant.mjs';
import {profile,service,resource,method,uuid,name,dateTime,businessReservationPolicy} from '../domain/config.mjs';
import {reservationServiceError,reservationResourceError,businessPolicyFields,withBusinessReservationPolicy} from '../domain/reservation-standard.mjs';
import {calendarRange} from '../domain/workspace-dates.mjs';
import {profileValidationMessage} from '../domain/profile-form.mjs';
import {expireHolds} from './engine.mjs';
import {reconcileTenant} from './reconcile.mjs';
import {openRange} from '../domain/availability.mjs';
import {formatScheduleConflict} from '../domain/operating-calendar.mjs';
import {randomBytes} from 'node:crypto';
import {hashPassword} from './auth.mjs';
const validate=(schema,data)=>{const parsed=schema.safeParse(data);if(!parsed.success)throw new HttpError(400,schema===profile?profileValidationMessage(parsed.error.issues[0]):(parsed.error.issues[0]?.message??'Data tidak valid'));return parsed.data;};
const activeStatuses="('held','proof_pending','approval_pending','correction','confirmed','checked_in')";
async function noActive(c,t,kind,id){
 const sql=kind==='service'?`SELECT 1 FROM bookings WHERE tenant_id=$1 AND service_id=$2 AND status IN ${activeStatuses} LIMIT 1`:`SELECT 1 FROM allocations a JOIN bookings b ON b.tenant_id=a.tenant_id AND b.id=a.booking_id WHERE a.tenant_id=$1 AND a.resource_id=$2 AND a.active AND b.status IN ${activeStatuses} LIMIT 1`;
 if((await c.query(sql,[t,id])).rowCount)throw new HttpError(409,'Masih memiliki reservasi aktif');
}
export async function catalog(a){if(a.role!=='owner'||!a.tenant_id)throw new HttpError(403,'Akses ditolak');
 const id=a.tenant_id;
 const queries=['SELECT id,name,slug,timezone,publication,published_at,expires_at,suspension,config FROM tenants WHERE id=$1','SELECT * FROM services WHERE tenant_id=$1 ORDER BY name LIMIT 500','SELECT * FROM resources WHERE tenant_id=$1 ORDER BY name LIMIT 500','SELECT * FROM service_resources WHERE tenant_id=$1','SELECT * FROM blocks WHERE tenant_id=$1 AND ends_at>now() ORDER BY starts_at LIMIT 500','SELECT * FROM payment_methods WHERE tenant_id=$1 ORDER BY label LIMIT 100',"SELECT id,username,active FROM accounts WHERE tenant_id=$1 AND role='staff' ORDER BY username LIMIT 100",'SELECT * FROM service_sessions WHERE tenant_id=$1 AND ends_at>now() ORDER BY starts_at LIMIT 500',"SELECT id,purpose,service_id,resource_id FROM media_assets WHERE tenant_id=$1 AND active AND purpose<>'qris' ORDER BY purpose,id LIMIT 500"];
 return tx(async client=>{await tenantScope(client,id);const results=[];
 for(const query of queries)results.push(await client.query(query,[id]));
 const [t,s,r,g,b,m,a2,ss,media]=results;
 return {tenant:t.rows[0],services:s.rows,resources:r.rows,groups:g.rows,blocks:b.rows,methods:m.rows,staff:a2.rows,sessions:ss.rows,media:media.rows};},{readOnly:true});
}
export async function catalogCommand(a,cmd,preview=false){
 if(!cmd||typeof cmd.action!=='string')throw new HttpError(400,'Data tidak valid');
 const action=cmd.action;
 if(['staff_create','staff_reset'].includes(action)&&Object.hasOwn(cmd,'password'))throw new HttpError(400,'Kata sandi sementara dibuat oleh sistem');
 const credential=!preview&&['staff_create','staff_reset'].includes(action)?randomBytes(32).toString('hex'):null;
 const pass=credential?await hashPassword(credential):null;
 return tenantWrite(a,'configure',['owner'],async(c,t)=>{
 await reconcileTenant(c,t);let entity=null;
  // Both preview and mutation use the tenant lock and identical guard rules.
  let guarded=null;
  if(action==='master_state')guarded={action,data:validate(z.object({kind:z.enum(['service','resource','method']),id:uuid,operation:z.enum(['activate','deactivate','delete'])}),cmd.data)};
  else if(action==='staff_state')guarded={action,data:validate(z.object({id:uuid,active:z.boolean()}),cmd.data)};
  else if(action==='publication')guarded={action,state:validate(z.enum(['live','paused']),cmd.state)};
  else if(['unblock','asset_hide','staff_reset'].includes(action))guarded={action,id:validate(uuid,cmd.id)};
  else if(action==='profile')guarded={action,data:validate(profile,cmd.data)};
  else if(action==='block')guarded={action,data:validate(z.object({resourceId:uuid.nullable(),start:dateTime,end:dateTime,reason:name}).refine(x=>Date.parse(x.end)>Date.parse(x.start)&&Date.parse(x.start)>=Date.now()),cmd.data)};
  else if(action==='resource')guarded={action,data:validate(resource,cmd.data)};
  else if(action==='service')guarded={action,data:validate(service,cmd.data)};
  else if(action==='payment_method')guarded={action,data:validate(method,cmd.data)};
  if(guarded){
   if(action==='resource'){
    const error=reservationResourceError(guarded.data);if(error)throw new HttpError(400,error);
   }
   if(action==='service'){
    const error=reservationServiceError(guarded.data);if(error)throw new HttpError(400,error);
    guarded.data=validate(service,{...guarded.data,config:withBusinessReservationPolicy(guarded.data.config,t.config.reservationPolicy)});
    const ids=guarded.data.groups.flatMap(g=>g.resources);
    const allowed=await c.query("SELECT id FROM resources WHERE tenant_id=$1 AND active AND kind='exclusive' AND id=ANY($2::uuid[])",[t.id,ids]);
    if(allowed.rowCount!==ids.length)throw new HttpError(400,'Pilih sumber daya eksklusif aktif.');
   }
   const impact=await catalogImpact(c,t,guarded);if(preview)return impact;enforceImpact(impact,cmd.confirmPreviousPayment===true);}
  else if(preview)throw new HttpError(400,'Pratinjau tidak didukung');
 if(action==='profile'){
  const v=validate(profile,cmd.data);
  if(t.published_at&&t.slug!==v.slug)throw new HttpError(409,'Slug terkunci');
  if(v.slug==='register'&&t.slug!==v.slug)throw new HttpError(409,'Alamat tidak tersedia. Pilih alamat lain.');
  const {slug,name,timezone,...config}=v;
  // Business policy has a dedicated audited command; profile saves cannot overwrite it.
  delete config.reservationPolicy;if(t.config.reservationPolicy)config.reservationPolicy=t.config.reservationPolicy;
  if(t.timezone!==timezone||JSON.stringify(t.config.schedule)!==JSON.stringify(config.schedule)){
   // catalogImpact checks future allocation conflicts under the same lock.
   const future=(await c.query('SELECT DISTINCT ss.id,s.name,sr.starts_at,sr.ends_at FROM service_sessions ss JOIN session_resources sr ON sr.tenant_id=ss.tenant_id AND sr.session_id=ss.id JOIN services s ON s.tenant_id=ss.tenant_id AND s.id=ss.service_id WHERE ss.tenant_id=$1 AND ss.active AND ss.ends_at>now() ORDER BY sr.starts_at',[t.id])).rows;
   const invalid=future.find(x=>!openRange(+new Date(x.starts_at),+new Date(x.ends_at),timezone,config.schedule));
   if(invalid)throw new HttpError(409,'Jam operasional baru berbenturan dengan sesi '+invalid.name+' ('+formatScheduleConflict(invalid.starts_at,invalid.ends_at,timezone)+'). Nonaktifkan sesi tersebut terlebih dahulu melalui Blok jadwal & sesi.');
  }
  await c.query('UPDATE tenants SET slug=$2,name=$3,timezone=$4,config=$5 WHERE id=$1',[t.id,slug,name,timezone,JSON.stringify(config)]);
 }else if(action==='reservation_policy'){
  const v=validate(businessReservationPolicy,cmd.data);
  await c.query("UPDATE tenants SET config=jsonb_set(config,'{reservationPolicy}',$2::jsonb,true) WHERE id=$1",[t.id,JSON.stringify(v)]);
  // Legacy services and all existing booking snapshots stay unchanged.
  await c.query("UPDATE services SET config=config || $2::jsonb WHERE tenant_id=$1 AND config->>'operatorOnlyReschedule'='true'",[t.id,JSON.stringify(businessPolicyFields(v))]);
  entity=t.id;
 }else if(action==='resource'){
  const v=validate(resource,cmd.data);
  if(v.id){await noActive(c,t.id,'resource',v.id);if((await c.query('SELECT 1 FROM session_resources sr JOIN service_sessions ss ON ss.tenant_id=sr.tenant_id AND ss.id=sr.session_id WHERE sr.tenant_id=$1 AND sr.resource_id=$2 AND ss.active AND sr.ends_at>now()',[t.id,v.id])).rowCount)throw new HttpError(409,'Sesi aktif');}
  const q=v.id?await c.query('UPDATE resources SET name=$3,kind=$4,capacity=$5 WHERE tenant_id=$1 AND id=$2 RETURNING id',[t.id,v.id,v.name,v.kind,v.capacity]):await c.query('INSERT INTO resources(tenant_id,name,kind,capacity) VALUES($1,$2,$3,$4) RETURNING id',[t.id,v.name,v.kind,v.capacity]);if(!q.rowCount)throw new HttpError(404,'Data tidak ditemukan');entity=q.rows[0].id;
 }else if(action==='service'){
  const v=guarded.data;
  if(v.id){await noActive(c,t.id,'service',v.id);if((await c.query('SELECT 1 FROM service_sessions WHERE tenant_id=$1 AND service_id=$2 AND active AND ends_at>now()',[t.id,v.id])).rowCount)throw new HttpError(409,'Sesi aktif');}
  const ids=v.groups.flatMap(g=>g.resources);
  const resources=(await c.query('SELECT id,kind FROM resources WHERE tenant_id=$1 AND active AND id=ANY($2::uuid[])',[t.id,ids])).rows;
  if(resources.length!==ids.length)throw new HttpError(400,'Sumber daya tidak valid');
  const shared=resources.filter(x=>x.kind==='shared');if(shared.length&&(shared.length!==1||v.groups.some(g=>g.resources.includes(shared[0].id)&&g.resources.length!==1)))throw new HttpError(400,'Gunakan satu sumber daya bersama per layanan sesi');
  const args=[v.name,v.confirmation,v.paymentMode,v.durationMin,v.durationMax,v.durationStep,v.bufferBefore,v.bufferAfter,v.minParticipants,v.maxParticipants,v.price,JSON.stringify(v.config)];
  const q=v.id?await c.query('UPDATE services SET name=$2,confirmation=$3,payment_mode=$4,duration_min=$5,duration_max=$6,duration_step=$7,buffer_before=$8,buffer_after=$9,min_participants=$10,max_participants=$11,price=$12,config=$13 WHERE tenant_id=$1 AND id=$14 RETURNING id',[t.id,...args,v.id]):await c.query('INSERT INTO services(tenant_id,name,confirmation,payment_mode,duration_min,duration_max,duration_step,buffer_before,buffer_after,min_participants,max_participants,price,config) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id',[t.id,...args]);
  if(!q.rowCount)throw new HttpError(404,'Data tidak ditemukan');entity=q.rows[0].id;
  await c.query('DELETE FROM service_resources WHERE tenant_id=$1 AND service_id=$2',[t.id,entity]);for(const g of v.groups)for(const rid of g.resources)await c.query('INSERT INTO service_resources(tenant_id,service_id,resource_id,group_key,selection) VALUES($1,$2,$3,$4,$5)',[t.id,entity,rid,g.key,g.selection]);
 }else if(action==='master_state'){
  const v=validate(z.object({kind:z.enum(['service','resource','method']),id:uuid,operation:z.enum(['activate','deactivate','delete'])}),cmd.data);
  const table={service:'services',resource:'resources',method:'payment_methods'}[v.kind];entity=v.id;
  if(v.kind!=='method'&&v.operation!=='activate'){await noActive(c,t.id,v.kind,v.id);const activeSession=v.kind==='service'?await c.query('SELECT 1 FROM service_sessions WHERE tenant_id=$1 AND service_id=$2 AND active AND ends_at>now()',[t.id,v.id]):await c.query('SELECT 1 FROM session_resources sr JOIN service_sessions ss ON ss.tenant_id=sr.tenant_id AND ss.id=sr.session_id WHERE sr.tenant_id=$1 AND sr.resource_id=$2 AND ss.active AND sr.ends_at>now()',[t.id,v.id]);if(activeSession.rowCount)throw new HttpError(409,'Nonaktifkan sesi terlebih dahulu');}
  if(v.operation==='delete'){
   if(v.kind==='service'&&(await c.query('SELECT 1 FROM bookings WHERE tenant_id=$1 AND service_id=$2 LIMIT 1',[t.id,v.id])).rowCount)throw new HttpError(409,'Memiliki histori');
   if(v.kind==='resource'&&(await c.query('SELECT 1 FROM allocations WHERE tenant_id=$1 AND resource_id=$2 LIMIT 1',[t.id,v.id])).rowCount)throw new HttpError(409,'Memiliki histori');
   if(v.kind==='method')throw new HttpError(409,'Metode pembayaran hanya dapat dinonaktifkan');
   if(v.kind==='service'&&(await c.query('SELECT 1 FROM service_sessions WHERE tenant_id=$1 AND service_id=$2 LIMIT 1',[t.id,v.id])).rowCount)throw new HttpError(409,'Memiliki histori sesi');
   if(v.kind==='resource'&&(await c.query('SELECT 1 FROM session_resources WHERE tenant_id=$1 AND resource_id=$2 UNION ALL SELECT 1 FROM service_resources WHERE tenant_id=$1 AND resource_id=$2 LIMIT 1',[t.id,v.id])).rowCount)throw new HttpError(409,'Masih digunakan layanan atau sesi');
   await c.query('DELETE FROM media_assets WHERE tenant_id=$1 AND '+(v.kind==='service'?'service_id':'resource_id')+'=$2',[t.id,v.id]);
   if(v.kind==='service')await c.query('DELETE FROM service_resources WHERE tenant_id=$1 AND service_id=$2',[t.id,v.id]);
   await c.query('DELETE FROM '+table+' WHERE tenant_id=$1 AND id=$2',[t.id,v.id]);
  }else await c.query('UPDATE '+table+' SET active=$3 WHERE tenant_id=$1 AND id=$2',[t.id,v.id,v.operation==='activate']);
 }else if(action==='payment_method'){
  const v=validate(method,cmd.data);if(v.kind==='qris'&&!(await c.query("SELECT 1 FROM media_assets WHERE tenant_id=$1 AND id=$2 AND purpose='qris' AND active",[t.id,v.details.qrAssetId])).rowCount)throw new HttpError(400,'QRIS membutuhkan gambar terverifikasi');
  const q=v.id?await c.query('UPDATE payment_methods SET kind=$3,label=$4,details=$5 WHERE tenant_id=$1 AND id=$2 RETURNING id',[t.id,v.id,v.kind,v.label,JSON.stringify(v.details)]):await c.query('INSERT INTO payment_methods(tenant_id,kind,label,details) VALUES($1,$2,$3,$4) RETURNING id',[t.id,v.kind,v.label,JSON.stringify(v.details)]);
  if(!q.rowCount)throw new HttpError(404,'Data tidak ditemukan');entity=q.rows[0].id;
 }else if(action==='staff_create'){
  const parsedUsername=z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{3,150}$/).safeParse(cmd.username);
  if(!parsedUsername.success)throw new HttpError(400,'Nama pengguna harus 3–150 karakter, menggunakan huruf, angka, titik, garis bawah, @ atau tanda hubung, tanpa spasi.');
  const username=parsedUsername.data;
  const created=await c.query("INSERT INTO accounts(tenant_id,role,username,password_hash,must_change_password,temporary_password_expires_at) VALUES($1,'staff',$2,$3,true,now()+interval '24 hours') ON CONFLICT (username) DO NOTHING RETURNING id",[t.id,username,pass]);
  if(!created.rowCount)throw new HttpError(409,'Nama pengguna sudah digunakan. Silakan pilih nama pengguna lain.');
  entity=created.rows[0].id;
 }else if(action==='staff_reset'){
  entity=validate(uuid,cmd.id);
  if(!(await c.query("UPDATE accounts SET password_hash=$3,must_change_password=true,temporary_password_expires_at=now()+interval '24 hours' WHERE tenant_id=$1 AND id=$2 AND role='staff'",[t.id,entity,pass])).rowCount)throw new HttpError(404,'Staf tidak ditemukan');
  await c.query('DELETE FROM sessions WHERE account_id=$1',[entity]);
 }else if(action==='asset_hide'){
  entity=validate(uuid,cmd.id);
  if(!(await c.query("UPDATE media_assets SET active=false WHERE tenant_id=$1 AND id=$2 AND purpose<>'qris' AND active",[t.id,entity])).rowCount)throw new HttpError(404,'Gambar tidak ditemukan');
 }else if(action==='staff_state'){
  const v=validate(z.object({id:uuid,active:z.boolean()}),cmd.data);entity=v.id;
  if(!(await c.query("UPDATE accounts SET active=$3 WHERE tenant_id=$1 AND id=$2 AND role='staff'",[t.id,v.id,v.active])).rowCount)throw new HttpError(404,'Staf tidak ditemukan');if(!v.active)await c.query('DELETE FROM sessions WHERE account_id=$1',[v.id]);
 }else if(action==='publication'){
  const v=validate(z.enum(['live','paused']),cmd.state);
  if(v==='paused'&&!t.published_at)throw new HttpError(409,'Belum dipublikasikan');
  if(v==='live'){
   if(!profile.safeParse({slug:t.slug,name:t.name,timezone:t.timezone,...t.config}).success)throw new HttpError(409,'Lengkapi profil');
   if(t.slug==='register'&&!t.published_at)throw new HttpError(409,'Alamat register tidak tersedia. Ubah alamat pada profil.');
   const usable=await c.query(`SELECT 1 FROM services s WHERE s.tenant_id=$1 AND s.active AND EXISTS(SELECT 1 FROM service_resources g WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id) AND NOT EXISTS(SELECT 1 FROM service_resources g JOIN resources r ON r.tenant_id=g.tenant_id AND r.id=g.resource_id WHERE g.tenant_id=s.tenant_id AND g.service_id=s.id GROUP BY g.group_key HAVING count(*) FILTER(WHERE r.active)=0) LIMIT 1`,[t.id]);if(!usable.rowCount)throw new HttpError(409,'Belum ada layanan dengan sumber daya aktif');
   if((await c.query("SELECT 1 FROM services WHERE tenant_id=$1 AND active AND payment_mode<>'onsite' AND (price>0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(config->'rates') x WHERE (x->>'amount')::bigint>0))",[t.id])).rowCount&&!(await c.query('SELECT 1 FROM payment_methods WHERE tenant_id=$1 AND active',[t.id])).rowCount)throw new HttpError(409,'Lengkapi metode pembayaran');
  }
  await c.query("UPDATE tenants SET publication=$2,published_at=coalesce(published_at,now()) WHERE id=$1",[t.id,v]);
 }else if(action==='block'){
  const v=validate(z.object({resourceId:uuid.nullable(),start:dateTime,end:dateTime,reason:name}).refine(x=>Date.parse(x.end)>Date.parse(x.start)&&Date.parse(x.start)>=Date.now()),cmd.data);
  if(v.resourceId&&!(await c.query('SELECT 1 FROM resources WHERE tenant_id=$1 AND id=$2',[t.id,v.resourceId])).rowCount)throw new HttpError(404,'Sumber daya tidak ditemukan');
  const conflict=(await c.query('SELECT starts_at,ends_at FROM allocations WHERE tenant_id=$1 AND active AND ($2::uuid IS NULL OR resource_id=$2) AND starts_at<$4 AND ends_at>$3 ORDER BY starts_at LIMIT 1',[t.id,v.resourceId,v.start,v.end])).rows[0];
  if(conflict)throw new HttpError(409,'Blokir berbenturan dengan reservasi aktif ('+formatScheduleConflict(conflict.starts_at,conflict.ends_at,t.timezone)+'). Selesaikan reservasi tersebut atau pilih waktu lain.');
  const sessionConflict=(await c.query('SELECT s.name,sr.starts_at,sr.ends_at FROM session_resources sr JOIN service_sessions ss ON ss.tenant_id=sr.tenant_id AND ss.id=sr.session_id JOIN services s ON s.tenant_id=ss.tenant_id AND s.id=ss.service_id WHERE sr.tenant_id=$1 AND ss.active AND ($2::uuid IS NULL OR sr.resource_id=$2) AND sr.starts_at<$4 AND sr.ends_at>$3 ORDER BY sr.starts_at LIMIT 1',[t.id,v.resourceId,v.start,v.end])).rows[0];
  if(sessionConflict)throw new HttpError(409,'Blokir berbenturan dengan sesi '+sessionConflict.name+' ('+formatScheduleConflict(sessionConflict.starts_at,sessionConflict.ends_at,t.timezone)+'). Nonaktifkan sesi tersebut atau pilih waktu lain.');
  entity=(await c.query('INSERT INTO blocks(tenant_id,resource_id,starts_at,ends_at,reason) VALUES($1,$2,$3,$4,$5) RETURNING id',[t.id,v.resourceId,v.start,v.end,v.reason])).rows[0].id;
 }else if(action==='unblock'){entity=validate(uuid,cmd.id);await c.query('DELETE FROM blocks WHERE tenant_id=$1 AND id=$2',[t.id,entity]);}
 else throw new HttpError(400,'Aksi tidak didukung');
 await audit(c,t.id,a.id,action,entity);return {ok:true,id:entity,...(credential?{credential}:{})};
 });
}

export async function catalogCalendar(a,anchor,kind,period='week'){
 if(typeof anchor!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(anchor)||!Number.isFinite(Date.parse(anchor+'T00:00:00Z'))||new Date(anchor+'T00:00:00Z').toISOString().slice(0,10)!==anchor||!['blocks','sessions'].includes(kind)||!['week','month'].includes(period))throw new HttpError(400,'Tanggal kalender tidak valid');
 return tenantWrite(a,'read',['owner'],async(c,t)=>{
  const {from,to}=calendarRange(anchor,t.timezone,period);
  const sql=kind==='blocks'?'SELECT id,resource_id,starts_at,ends_at,reason FROM blocks WHERE tenant_id=$1 AND starts_at<$3 AND ends_at>$2 ORDER BY starts_at,id LIMIT 1001':'SELECT id,service_id,starts_at,ends_at,capacity,active FROM service_sessions WHERE tenant_id=$1 AND starts_at<$3 AND ends_at>$2 ORDER BY starts_at,id LIMIT 1001';
  const rows=(await c.query(sql,[t.id,from,to])).rows;
  return {entries:rows.slice(0,1000),truncated:rows.length>1000};
 });
}
