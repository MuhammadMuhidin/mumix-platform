import { financeRead } from "./service";
import { localDate } from "./queries";
import { digest } from "@/modules/auth/secrets";
import { db } from "@/shared/db";
import { authenticate } from "@/modules/auth/guards";
import { denied } from "@/shared/errors";

export function customerExperience(token:string|undefined,includeHistory=true){
 return financeRead(token,async(tx,ctx)=>{
  const t=ctx.tenantId;
  const profile=await tx.profile.findUnique({where:{tenant_id:t},select:{timezone:true,status:true}});
  const timezone=profile?.timezone??"Asia/Jakarta";
  const [{now}]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
  const today=localDate(now,timezone);
  const [metrics]=await tx.$queryRaw<{balance:string;income:string;expense:string;arrears:string;members:number;inactive:number;paid:number;billed:number;proofs:number;hasOpening:boolean;hasContribution:boolean;hasInvoice:boolean}[]>`
   SELECT totals.closing AS balance,totals.income,totals.expense,totals.arrears,
    (SELECT count(*)::int FROM memberships WHERE tenant_id=${t}::uuid AND joined_on<=${today}::date AND (inactive_on IS NULL OR inactive_on>${today}::date)) AS members,
    (SELECT count(*)::int FROM members m WHERE m.tenant_id=${t}::uuid AND EXISTS(SELECT 1 FROM memberships h WHERE h.tenant_id=m.tenant_id AND h.member_id=m.id AND h.joined_on<=${today}::date AND h.inactive_on<=${today}::date) AND NOT EXISTS(SELECT 1 FROM memberships h WHERE h.tenant_id=m.tenant_id AND h.member_id=m.id AND h.joined_on<=${today}::date AND (h.inactive_on IS NULL OR h.inactive_on>${today}::date))) AS inactive,
    (SELECT count(*)::int FROM invoices WHERE tenant_id=${t}::uuid AND period=date_trunc('month',${today}::date)::date AND voided_at IS NULL AND paid_by IS NOT NULL) AS paid,
    (SELECT count(*)::int FROM invoices WHERE tenant_id=${t}::uuid AND period=date_trunc('month',${today}::date)::date AND voided_at IS NULL) AS billed,
    (SELECT count(*)::int FROM payment_proofs WHERE tenant_id=${t}::uuid AND ready AND status='PENDING') AS proofs,
    EXISTS(SELECT 1 FROM ledger_entries WHERE tenant_id=${t}::uuid AND kind='OPENING') AS "hasOpening",
    EXISTS(SELECT 1 FROM contribution_types WHERE tenant_id=${t}::uuid) AS "hasContribution",
    EXISTS(SELECT 1 FROM invoices WHERE tenant_id=${t}::uuid AND voided_at IS NULL) AS "hasInvoice"
   FROM cash_report_totals(${t}::uuid,date_trunc('month',${today}::date)::date,${today}::date,${today}::date) totals`;
  const categories=await tx.categories.findMany({where:{tenant_id:t,archived:false},select:{id:true,name:true,direction:true},orderBy:{name:"asc"}});
  const recent=includeHistory?await tx.$queryRaw<{id:string;label:string;day:string;direction:string;amount:string}[]>`SELECT id,note AS label,effective_on::text AS day,direction,amount::text FROM ledger_entries WHERE tenant_id=${t}::uuid AND effective_on<=${today}::date ORDER BY effective_on DESC,posted_at DESC,id DESC LIMIT 5`:[];
  const monthly=includeHistory?await tx.$queryRaw<{month:string;income:string;expense:string}[]>`
   WITH monthly AS (SELECT date_trunc('month',effective_on)::date AS month, sum(amount) FILTER(WHERE direction='INCOME') AS income, sum(amount) FILTER(WHERE direction='EXPENSE') AS expense FROM ledger_entries WHERE tenant_id=${t}::uuid AND effective_on BETWEEN (date_trunc('month',${today}::date)-interval '5 months')::date AND ${today}::date GROUP BY 1) SELECT to_char(m.day,'YYYY-MM') AS month,coalesce(r.income,0)::text AS income,coalesce(r.expense,0)::text AS expense FROM generate_series(date_trunc('month',${today}::date)-interval '5 months',date_trunc('month',${today}::date),interval '1 month') m(day) LEFT JOIN monthly r ON r.month=m.day::date ORDER BY m.day`:[];
  const steps=[
   {id:"profile",label:"Atur identitas kas",href:"/dashboard/transparency",done:!!profile&&profile.status!=="ARCHIVED"},
   {id:"category",label:"Siapkan kategori transaksi",href:"/dashboard/categories",done:categories.length>0},
   {id:"opening",label:"Catat saldo awal jika ada",href:"/dashboard/ledger",done:metrics.hasOpening,optional:true},
   {id:"member",label:"Tambahkan anggota",href:"/dashboard/members",done:metrics.members>0},
   {id:"contribution",label:"Buat jenis iuran",href:"/dashboard/contributions",done:metrics.hasContribution,optional:true},
   {id:"invoice",label:"Terbitkan tagihan",href:"/dashboard/contributions",done:metrics.hasInvoice,optional:true},
   {id:"publication",label:"Publikasikan portal transparansi",href:"/dashboard/transparency",done:profile?.status==="PUBLISHED",optional:true},
  ];
  return {...metrics,categories,recent,monthly,today,timezone,steps,retryScope:digest("cash-attempt:"+t)};
 });
}

export function memberFinancialDetail(token:string|undefined,id:string){
 return financeRead(token,async(tx,ctx)=>{
  const t=ctx.tenantId;
  const member=await tx.members.findFirst({where:{tenant_id:t,id},select:{id:true,name:true,code:true}});
  if(!member)return null;
  const profile=await tx.profile.findUnique({where:{tenant_id:t},select:{timezone:true}});
  const today=localDate(new Date(),profile?.timezone??"Asia/Jakarta");
  const [total]=await tx.$queryRaw<{arrears:string}[]>`SELECT coalesce(sum(amount),0)::text AS arrears FROM invoices WHERE tenant_id=${t}::uuid AND member_id=${id}::uuid AND voided_at IS NULL AND paid_by IS NULL AND due_on<${today}::date`;
  const membership=await tx.$queryRaw<{id:string;start:string;end:string|null}[]>`SELECT id,joined_on::text AS start,inactive_on::text AS end FROM memberships WHERE tenant_id=${t}::uuid AND member_id=${id}::uuid ORDER BY joined_on DESC LIMIT 25`;
  const invoices=await tx.$queryRaw<{id:string;label:string;day:string;status:string;amount:string}[]>`SELECT i.id,c.name AS label,i.due_on::text AS day,CASE WHEN i.voided_at IS NOT NULL THEN 'Dibatalkan' WHEN i.paid_by IS NOT NULL THEN 'Lunas' WHEN i.due_on<${today}::date THEN 'Menunggak' ELSE 'Belum jatuh tempo' END AS status,i.amount::text FROM invoices i JOIN contribution_types c ON (c.tenant_id,c.id)=(i.tenant_id,i.contribution_id) WHERE i.tenant_id=${t}::uuid AND i.member_id=${id}::uuid ORDER BY i.due_on DESC,i.id DESC LIMIT 25`;
  const payments=await tx.$queryRaw<{id:string;day:string;method:string;amount:string;reversed:boolean}[]>`SELECT p.id,p.received_on::text AS day,p.method,p.amount::text,EXISTS(SELECT 1 FROM ledger_entries e WHERE e.tenant_id=p.tenant_id AND e.payment_id=p.id AND e.kind='REVERSAL') AS reversed FROM payments p WHERE tenant_id=${t}::uuid AND member_id=${id}::uuid ORDER BY received_on DESC,id DESC LIMIT 25`;
  return {member,total,membership,invoices,payments};
 });
}

// Control role is already used for session authentication. This read is bound to the authenticated customer, never a supplied tenant ID.
export function customerSubscription(token:string|undefined){
 return db("control").$transaction(async tx=>{
  
  const actor=await authenticate(tx,token);
  if(actor.role!=="CUSTOMER"||!actor.tenant_id)throw denied();
  const [row]=await tx.$queryRaw<{email:string;plan:string|null;endsAt:Date|null;days:number|null}[]>`SELECT a.email,s.plan_name AS plan,s.ends_at AS "endsAt",s.days FROM accounts a JOIN tenants t ON t.owner_id=a.id LEFT JOIN subscriptions s ON s.tenant_id=t.id WHERE a.id=${actor.user_id}::uuid AND t.id=${actor.tenant_id}::uuid`;
  if(!row)throw denied();
  return {...row,remainingDays:row.endsAt?Math.max(0,Math.ceil((row.endsAt.getTime()-Date.now())/86400000)):0};
 });
}
