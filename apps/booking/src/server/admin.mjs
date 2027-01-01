import {z} from 'zod';
import {adminImpact,enforceImpact} from './action-guard.mjs';
import {controlTx as tx,db,tenantLock,HttpError,audit} from './db.mjs';
import {randomBytes} from 'node:crypto';
import {hashPassword} from './auth.mjs';
import {customerEmail,isCustomerEmail,passwordRecovery} from './recovery.mjs';
import {smtpOptions} from '../shared/password-email/index.mjs';
import {canResendReset,deliveryStatusLabels,emailChangeStatusLabels,pendingDelivery,passwordStatusLabel} from '../shared/password-email/recovery.mjs';
const uuid=z.string().uuid(),name=z.string().trim().min(1).max(150),email=z.string().refine(isCustomerEmail).transform(customerEmail),money=z.number().int().min(0).max(1000000000000);
const recoveryActions=/** @type {const} */(['reset_owner','resend_setup','resend_reset']);
const packageData={name,description:z.string().max(3000),price:money,durationDays:z.number().int().min(1).max(3650),regularPrice:money.nullable().optional(),featured:z.boolean().optional()};
const command=z.discriminatedUnion('action',[
 z.object({action:z.literal('create_package'),...packageData}),
 z.object({action:z.literal('update_package'),id:uuid,...packageData,active:z.boolean()}),
 z.object({action:z.literal('create_owner'),name,username:email}).strict(),
 z.object({action:z.literal('activate'),tenantId:uuid,packageId:uuid,reference:name}),
 z.object({action:z.literal('renew'),tenantId:uuid,packageId:uuid,reference:name,expectedEnd:z.string().datetime()}),
 z.object({action:z.enum(recoveryActions),tenantId:uuid,email}).strict(),
 z.object({action:z.literal('migrate_owner_email'),tenantId:uuid,username:z.string().max(150),email}).strict(),
 z.object({action:z.literal('change_owner_email'),tenantId:uuid,username:z.string().max(150),email}).strict(),
 z.object({action:z.literal('resend_owner_email'),tenantId:uuid,username:z.string().max(150)}).strict(),
 z.object({action:z.literal('cancel_owner_email'),tenantId:uuid,username:z.string().max(150)}).strict(),
 z.object({action:z.literal('set_signup'),enabled:z.boolean()}).strict(),
 z.object({action:z.literal('suspend'),tenantId:uuid,state:z.enum(['none','limited','blocked']),reason:name})
]);
export async function adminList(){const [p,t,stats,signupSettings]=await Promise.all([
 db().query('SELECT id,name,description,price,duration_days,active,regular_price,featured FROM packages ORDER BY name,id LIMIT 500'),
 db().query(`SELECT t.id,t.name,t.slug,t.publication,t.suspension,t.expires_at,a.username,a.active,a.password_setup_pending,(a.email_verified_at IS NOT NULL) AS email_verified,(a.password_updated_at IS NOT NULL) AS password_updated,a.id AS account_id,
  (SELECT count(*)::int FROM subscriptions s WHERE s.tenant_id=t.id) AS subscription_count,
  (EXISTS(SELECT 1 FROM signup_trials st WHERE st.tenant_id=t.id) AND NOT EXISTS(SELECT 1 FROM subscriptions s WHERE s.tenant_id=t.id)) AS trial FROM tenants t JOIN accounts a ON a.tenant_id=t.id AND a.role='owner' ORDER BY t.name,t.id LIMIT 500`),
 db().query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE t.expires_at>now() AND NOT trial.value)::int AS active,count(*) FILTER (WHERE t.expires_at>now() AND trial.value)::int AS trial,count(*) FILTER (WHERE t.expires_at<=now())::int AS expired,count(*) FILTER (WHERE t.expires_at IS NULL)::int AS pending,count(*) FILTER (WHERE t.suspension='blocked')::int AS blocked FROM tenants t JOIN accounts a ON a.tenant_id=t.id AND a.role='owner'
  CROSS JOIN LATERAL (SELECT EXISTS(SELECT 1 FROM signup_trials st WHERE st.tenant_id=t.id) AND NOT EXISTS(SELECT 1 FROM subscriptions s WHERE s.tenant_id=t.id) AS value) trial`),
 db().query('SELECT enabled FROM signup_settings WHERE singleton=true')
]);
 const ids=t.rows.map(row=>row.account_id);
 const [statuses,emailChanges]=await Promise.all([passwordRecovery.statuses(db(),ids),passwordRecovery.emailStatuses(db(),ids)]);
 const tenants=t.rows.map(({account_id,...tenant})=>{
  const delivery=statuses.get(account_id),change=emailChanges.get(account_id);
  const passwordLabel=passwordStatusLabel(delivery,tenant.password_setup_pending,tenant.password_updated);
  return {...tenant,passwordLabel,hasEmail:isCustomerEmail(tenant.username),emailChange:change?{...change,label:emailChangeStatusLabels[change.status],smtpLabel:deliveryStatusLabels[change.smtpStatus]}:null,pending:pendingDelivery(delivery)||change?.status==='pending',
   delivery:delivery?{purpose:delivery.purpose,status:delivery.status,label:passwordStatusLabel(delivery,tenant.password_setup_pending),smtpLabel:deliveryStatusLabels[delivery.smtpStatus]}:null};
 });
 return {packages:p.rows,tenants,tenantSummary:stats.rows[0],signupEnabled:signupSettings.rows[0]?.enabled===true};
}
export async function adminSubscriptionHistory(actor,tenantId,page){
 if(actor.role!=='admin'||actor.tenant_id!==null)throw new HttpError(403,'Akses ditolak');
 if(!uuid.safeParse(tenantId).success||!Number.isSafeInteger(page)||page<1||page>100000)throw new HttpError(400,'Parameter riwayat tidak valid');
 const size=10;
 const {rows}=await db().query(`WITH history AS (
  SELECT s.id,s.reference,s.snapshot->>'name' AS package_name,s.snapshot->>'price' AS price,s.snapshot->>'duration_days' AS duration_days,
   s.start_at,s.end_at,e.created_at AS activated_at,e.detail->>'transactionType' AS recorded_type,
   lag(s.end_at) OVER (ORDER BY s.start_at,s.end_at,s.id) AS previous_end
  FROM subscriptions s
  LEFT JOIN LATERAL (SELECT created_at,detail FROM audit_events
   WHERE tenant_id=s.tenant_id AND entity_id=s.id AND action IN ('activate','renew') ORDER BY id LIMIT 1) e ON true
  WHERE s.tenant_id=$1
 )
 SELECT id,reference,package_name,price,duration_days,start_at,end_at,activated_at,
 CASE WHEN recorded_type IN ('Konversi uji coba','Aktivasi pertama','Perpanjangan','Aktivasi kembali') THEN recorded_type
      WHEN activated_at IS NULL THEN 'Tidak diketahui'
      WHEN start_at>activated_at THEN 'Perpanjangan'
      WHEN previous_end IS NULL THEN 'Aktivasi pertama'
      WHEN previous_end>activated_at THEN 'Perpanjangan'
      ELSE 'Aktivasi kembali' END AS transaction_type
 FROM history ORDER BY start_at DESC,end_at DESC,id DESC LIMIT $2 OFFSET $3`,[tenantId,size+1,(page-1)*size]);
 return {items:rows.slice(0,size),hasMore:rows.length>size};
}
export async function adminMonitoring(actor,q,page){
 if(actor.role!=='admin'||actor.tenant_id!==null)throw new HttpError(403,'Akses ditolak');
 if(!Number.isSafeInteger(page)||page<1||page>100000)throw new HttpError(400,'Parameter monitoring tidak valid');
 const size=10,params=[],where=[],p=[];
 if(q){where.push('action ILIKE $'+(params.push('%'+q+'%')&&params.length));}
 const [{count}]=await db().query('SELECT count(*)::int AS count FROM audit_events'+(where.length?' WHERE '+where.join(' AND '):''),params);
 p.push(size,(page-1)*size);
 const {rows}=await db().query('SELECT ae.id,ae.action,ae.created_at,a.username AS actor_username FROM audit_events ae LEFT JOIN accounts a ON a.id=ae.actor_id'+(where.length?' WHERE '+where.join(' AND '):'')+' ORDER BY ae.created_at DESC,ae.id DESC LIMIT $'+(params.push(size)&&params.length)+' OFFSET $'+(params.push((page-1)*size)&&params.length),params.slice(0,-2));
 return {items:rows,hasMore:rows.length>size};
 }

async function setSignup(c,actor,enabled,preview){
 if(preview)throw new HttpError(400,'Pratinjau tidak didukung');
 if(enabled){
  let ready=/^[a-fA-F0-9]{64}$/.test(process.env.SMTP_OUTBOX_KEY??'');
  try{smtpOptions(process.env);}catch{ready=false;}
  if(!ready)throw new HttpError(503,'Pengiriman email belum dikonfigurasi. Pendaftaran tidak dapat diaktifkan.');
 }
 await c.query('UPDATE signup_settings SET enabled=$1 WHERE singleton=true',[enabled]);
 // A business published at /register before signup existed keeps that address.
 if(enabled&&(await c.query("SELECT 1 FROM tenants WHERE slug='register' AND published_at IS NOT NULL")).rowCount)
  throw new HttpError(409,'Alamat /register sudah dipakai halaman usaha yang terbit. Pendaftaran tidak dapat diaktifkan.');
 await audit(c,null,actor.id,enabled?'signup_enabled':'signup_disabled');
 return {ok:true};
}

export async function adminCommand(actor,input,preview=false){
 if(actor.role!=='admin'||actor.tenant_id!==null)throw new HttpError(403,'Akses ditolak');
 const parsed=command.safeParse(input);if(!parsed.success)throw new HttpError(400,'Data tidak valid');
 const x=parsed.data;
 const hash=!preview&&x.action==='create_owner'?await hashPassword(randomBytes(32).toString('hex')):null;
 return tx(async c=>{
 const valid=await c.query("SELECT 1 FROM accounts a JOIN sessions s ON s.account_id=a.id WHERE a.id=$1 AND a.role='admin' AND a.active AND s.token_hash=$2 AND s.expires_at>now() FOR SHARE OF a",[actor.id,actor.sessionHash]);if(!valid.rowCount)throw new HttpError(403,'Akses ditolak');
 if(x.action==='create_package'||x.action==='update_package'){
  // Serialize package edits; omitted fields from old clients preserve existing presentation.
  await c.query('SELECT pg_advisory_xact_lock(78162043)');
  const old=x.action==='update_package'?(await c.query('SELECT regular_price,featured FROM packages WHERE id=$1 FOR UPDATE',[x.id])).rows[0]:null;
  if(x.action==='update_package'&&!old)throw new HttpError(404,'Paket tidak ditemukan');
  const impact=await adminImpact(c,x);if(preview)return impact;enforceImpact(impact);
  const regular=x.regularPrice===undefined?(old?.regular_price??null):x.regularPrice;
  if(regular!==null&&BigInt(regular)<=BigInt(x.price))throw new HttpError(400,'Harga normal harus lebih besar dari harga jual');
  const active=x.action==='create_package'||x.active;
  const featured=active&&(x.featured??old?.featured??false);
  if(featured&&(await c.query('SELECT 1 FROM packages WHERE active AND featured AND ($1::uuid IS NULL OR id<>$1)',[x.action==='update_package'?x.id:null])).rowCount)throw new HttpError(409,'Nonaktifkan paket unggulan sebelumnya terlebih dahulu');
  const args=[x.name,x.description,x.price,x.durationDays,regular,featured];
  const q=x.action==='create_package'?await c.query('INSERT INTO packages(name,description,price,duration_days,regular_price,featured) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',args):await c.query('UPDATE packages SET name=$1,description=$2,price=$3,duration_days=$4,regular_price=$5,featured=$6,active=$7 WHERE id=$8 RETURNING id',[...args,x.active,x.id]);
  if(!q.rowCount)throw new HttpError(404,'Paket tidak ditemukan');
  await audit(c,null,actor.id,x.action,q.rows[0].id);return q.rows[0];
 }
 if(x.action==='create_owner'){
  if(preview)throw new HttpError(400,'Pratinjau tidak didukung');
  const tenant=(await c.query('INSERT INTO tenants(name) VALUES($1) RETURNING id',[x.name])).rows[0];
  const owner=(await c.query(`INSERT INTO accounts(tenant_id,role,username,password_hash,password_setup_pending)
   VALUES($1,'owner',$2,$3,true) RETURNING id`,[tenant.id,x.username,hash])).rows[0];
  if(!await passwordRecovery.issue(c,{id:owner.id,email:x.username,setupPending:true},'setup'))
   throw new HttpError(503,'Pengaturan kata sandi belum dapat dijadwalkan.');
  await audit(c,tenant.id,actor.id,x.action,tenant.id);
  return {...tenant,email:x.username};
 }
 if(x.action==='set_signup')return setSignup(c,actor,x.enabled,preview);
 const t=await tenantLock(c,x.tenantId);
 if(x.action==='suspend'){const impact=await adminImpact(c,x,t);if(preview)return impact;enforceImpact(impact);}
 else if(preview)throw new HttpError(400,'Pratinjau tidak didukung');
 if(x.action==='activate'||x.action==='renew'){
  const p=(await c.query('SELECT id,name,description,price,duration_days FROM packages WHERE id=$1 AND active FOR SHARE',[x.packageId])).rows[0];if(!p)throw new HttpError(404,'Paket tidak aktif');
  const existing=(await c.query('SELECT id,package_id,end_at FROM subscriptions WHERE tenant_id=$1 AND reference=$2',[t.id,x.reference])).rows[0];
  if(existing){if(existing.package_id!==p.id)throw new HttpError(409,'Referensi pembayaran telah dipakai');return existing;}
  if(t.suspension==='blocked')throw new HttpError(409,'Pulihkan akses pelanggan terlebih dahulu');
  if(x.action==='activate'&&t.expires_at)throw new HttpError(409,'Gunakan perpanjangan atau aktivasi kembali');
  if(x.action==='renew'&&(!t.expires_at||new Date(t.expires_at).toISOString()!==x.expectedEnd))throw new HttpError(409,'Status langganan berubah. Muat ulang halaman.');
  const row=(await c.query(`INSERT INTO subscriptions(tenant_id,package_id,snapshot,start_at,end_at,activated_by,reference)
  SELECT id,$2,$3::jsonb,greatest(coalesce(expires_at,now()),now()),greatest(coalesce(expires_at,now()),now())+($4::integer*interval '1 day'),$5,$6 FROM tenants WHERE id=$1 RETURNING id,end_at`,[t.id,p.id,JSON.stringify(p),p.duration_days,actor.id,x.reference])).rows[0];
  const kind=(await c.query(`SELECT CASE WHEN $1::timestamptz>now() THEN 'Perpanjangan'
   WHEN $1::timestamptz IS NOT NULL OR EXISTS(SELECT 1 FROM subscriptions WHERE tenant_id=$2 AND id<>$3) THEN 'Aktivasi kembali'
   ELSE 'Aktivasi pertama' END AS kind`,[t.expires_at,t.id,row.id])).rows[0].kind;
  const conversion=(await c.query('SELECT 1 FROM signup_trials st WHERE st.tenant_id=$1 AND NOT EXISTS(SELECT 1 FROM subscriptions WHERE tenant_id=$1 AND id<>$2)',[t.id,row.id])).rowCount;
   await c.query('UPDATE tenants SET expires_at=$2 WHERE id=$1',[t.id,row.end_at]);await audit(c,t.id,actor.id,x.action,row.id,{transactionType:conversion?'Konversi uji coba':kind});return row;
 }
 if(x.action==='reset_owner'||x.action==='resend_setup'||x.action==='resend_reset'||x.action==='migrate_owner_email'||x.action==='change_owner_email'||x.action==='resend_owner_email'||x.action==='cancel_owner_email'){
  const owner=(await c.query(`SELECT id,username,active,password_setup_pending FROM accounts
   WHERE tenant_id=$1 AND role='owner' FOR UPDATE`,[t.id])).rows[0];
  if(!owner)throw new HttpError(404,'Pemilik tidak ditemukan');
  if(x.action==='change_owner_email'||x.action==='migrate_owner_email'||x.action==='resend_owner_email'||x.action==='cancel_owner_email'){
   if(!owner.active||t.suspension==='blocked'||owner.username!==x.username)
    throw new HttpError(409,'Identitas atau status akun berubah.');
   const action=x.action==='resend_owner_email'?'resend':x.action==='cancel_owner_email'?'cancel':'request';
   if(!await passwordRecovery.requestEmailChange(c,{id:owner.id,email:owner.username,setupPending:owner.password_setup_pending},action,'email' in x?x.email:undefined))
    throw new HttpError(409,'Perubahan email tidak tersedia. Periksa alamat dan status permintaan.');
   await audit(c,t.id,actor.id,x.action,owner.id);
   return {ok:true};
  }
  const setup=x.action==='resend_setup';
  if(!owner.active||t.suspension==='blocked'||owner.username!==x.email||owner.password_setup_pending!==setup)
   throw new HttpError(409,'Pengiriman tidak tersedia untuk akun ini.');
  if(x.action==='resend_reset'&&!canResendReset(await passwordRecovery.status(c,owner.id)))
   throw new HttpError(409,'Belum ada permintaan reset untuk dikirim ulang.');
  if(!await passwordRecovery.issue(c,{id:owner.id,email:x.email,setupPending:setup},setup?'setup':'reset'))
   throw new HttpError(429,'Mohon tunggu sebelum mengirim ulang email.');
  await audit(c,t.id,actor.id,x.action,owner.id);
  return {ok:true};
 }
 if(x.action!=='suspend')throw new HttpError(400,'Data tidak valid');
 await c.query('UPDATE tenants SET suspension=$2,suspended_reason=$3 WHERE id=$1',[t.id,x.state,x.reason]);
 if(x.state==='blocked'){
  const owner=(await c.query("SELECT id FROM accounts WHERE tenant_id=$1 AND role='owner' FOR UPDATE",[t.id])).rows[0];
  if(owner){await passwordRecovery.revoke(c,owner.id);await passwordRecovery.cancelEmailChange(c,owner.id);}
  await c.query('DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE tenant_id=$1)',[t.id]);
 }
 await audit(c,t.id,actor.id,x.action,t.id,{state:x.state,reason:x.reason});return {ok:true};
 });
}
