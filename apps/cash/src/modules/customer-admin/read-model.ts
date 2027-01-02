import { adminTask } from "@/modules/auth/guards";
import type { Tx } from "@/shared/db";
import { recovery } from '@/modules/auth/customer-recovery';
import { TRIAL_PLAN_ID } from "@/modules/subscription/trial";

export const ADMIN_PAGE_SIZE = 20;
export const accountFilters = ["ACTIVE", "SUSPENDED"] as const;
export const subscriptionFilters = ["ACTIVE", "PENDING", "ENDING", "EXPIRED", "REVOKED"] as const;
export const auditFilters = ["CUSTOMER", "PLAN", "SUBSCRIPTION", "ADMIN", "SIGNUP"] as const;

export type CustomerFilter = {
  page: number;
  query: string;
  account?: string;
  subscription?: string;
};

type Customer = {
  id: string; email: string; status: string; createdAt: Date;
  entitlement: string; planName: string | null; startsAt: Date | null;
  endsAt: Date | null; days: number | null; ending: boolean;
  isTrial: boolean;
  setupPending: boolean; emailVerified: boolean; passwordUpdated: boolean;
};

function paginate<T>(rows: T[]) {
  return { rows: rows.slice(0, ADMIN_PAGE_SIZE), hasNext: rows.length > ADMIN_PAGE_SIZE };
}

export function adminCustomers(token: string | undefined, filter: CustomerFilter) {
  return adminTask(token, async (tx) => {
    const { page, query, account = "", subscription = "" } = filter;
    const rows = await tx.$queryRaw<Customer[]>`
      WITH customers AS (
        SELECT a.id,a.email,a.status::text AS status,a.created_at AS "createdAt",
          (a.password_hash IS NULL) AS "setupPending", (a.email_verified_at IS NOT NULL) AS "emailVerified", (a.password_updated_at IS NOT NULL) AS "passwordUpdated",
          effective_subscription(t.id) AS entitlement,s.plan_name AS "planName",
          coalesce(s.plan_id=${TRIAL_PLAN_ID}::uuid,false) AS "isTrial",
          s.starts_at AS "startsAt",s.ends_at AS "endsAt",s.days,
          coalesce(s.revoked_at IS NULL
            AND s.starts_at<=statement_timestamp() AND s.ends_at>statement_timestamp()
            AND s.ends_at<=statement_timestamp()+interval '7 days',false) AS ending
        FROM accounts a JOIN tenants t ON t.owner_id=a.id
        LEFT JOIN subscriptions s ON s.tenant_id=t.id
      )
      SELECT * FROM customers
      WHERE (${query}='' OR strpos(lower(email),lower(${query}))>0)
        AND (${account}='' OR status=${account})
        AND (${subscription}='' OR (${subscription}='ENDING' AND ending)
          OR entitlement=${subscription})
      ORDER BY email,id LIMIT ${ADMIN_PAGE_SIZE + 1} OFFSET ${(page-1)*ADMIN_PAGE_SIZE}`;
    const result = paginate(rows);
    const ids = result.rows.map(({ id }) => id);
    const statuses = await recovery.statuses(tx, ids);
    const emailChanges = await recovery.emailStatuses(tx, ids);
    return { ...result, rows: result.rows.map(row => ({ ...row, delivery: statuses.get(row.id) ?? null, emailChange: emailChanges.get(row.id) ?? null })) };
  });
}

export function adminMetrics(token: string | undefined) {
  return adminTask(token, async (tx) => {
    const [metrics] = await tx.$queryRaw<{
      customers: number; active: number; pending: number; ending: number;
      expired: number; suspended: number; plans: number; revoked: number;
    }[]>`
      WITH states AS (
        SELECT a.status,effective_subscription(t.id) AS entitlement,s.ends_at
        FROM tenants t JOIN accounts a ON a.id=t.owner_id
        LEFT JOIN subscriptions s ON s.tenant_id=t.id
      )
      SELECT count(*)::int AS customers,
        count(*) FILTER (WHERE entitlement='ACTIVE')::int AS active,
        count(*) FILTER (WHERE entitlement='PENDING')::int AS pending,
        count(*) FILTER (WHERE entitlement='ACTIVE'
          AND ends_at<=statement_timestamp()+interval '7 days')::int AS ending,
        count(*) FILTER (WHERE entitlement='EXPIRED')::int AS expired,
        count(*) FILTER (WHERE entitlement='REVOKED')::int AS revoked,
        count(*) FILTER (WHERE status='SUSPENDED')::int AS suspended,
        (SELECT count(*)::int FROM plans WHERE available) AS plans
      FROM states`;
    return metrics;
  });
}

const planSelect = { id:true, name:true, description:true, days:true, price:true, available:true } as const;
async function plans(tx: Tx, page: number, availableOnly: boolean, unbounded = false, archived = false) {
  const rows = await tx.plan.findMany({
    where: { id: { not: TRIAL_PLAN_ID }, ...(availableOnly ? { available:true } : archived ? { available:false } : {}) },
    orderBy: [{price:"asc"},{days:"asc"},{name:"asc"},{id:"asc"}],
    ...(unbounded ? {} : { skip:(page-1)*ADMIN_PAGE_SIZE, take:ADMIN_PAGE_SIZE+1 }),
    select:planSelect,
  });
  return rows.map(p=>({...p,price:p.price.toString()}));
}
export function adminPlans(token: string | undefined, page: number, availability = "") {
  return adminTask(token, async tx=>paginate(await plans(tx,page,availability==="available",false,availability==="archived")));
}
export function subscriptionChoices(token: string | undefined) {
  return adminTask(token, tx=>plans(tx,1,true,true));
}

export function adminHistory(token: string | undefined, customerId: string, page: number) {
  return adminTask(token, async tx=>{
    const customer=await tx.account.findFirst({where:{id:customerId,role:"CUSTOMER"},select:{email:true}});
    if(!customer) return {customer:null,rows:[],hasNext:false};
    const rows=await tx.$queryRaw<{
      id:string; action:string; createdAt:Date; actor:string; name:string|null;
      price:string|null; days:string|null; startsAt:string|null; endsAt:string|null;
    }[]>`
      SELECT e.id,e.action,e.created_at AS "createdAt",a.email AS actor,
        e.snapshot->>'name' AS name,e.snapshot->>'price' AS price,
        e.snapshot->>'days' AS days,e.snapshot->>'startsAt' AS "startsAt",
        e.snapshot->>'endsAt' AS "endsAt"
      FROM subscription_events e JOIN tenants t ON t.id=e.tenant_id
      JOIN accounts a ON a.id=e.actor_id
      WHERE t.owner_id=${customerId}::uuid
      ORDER BY e.created_at DESC,e.id DESC
      LIMIT ${ADMIN_PAGE_SIZE+1} OFFSET ${(page-1)*ADMIN_PAGE_SIZE}`;
    return {customer,...paginate(rows)};
  });
}

export function adminAudit(token: string | undefined, filter: {page:number;query:string;category:string;from:string;to:string}) {
  return adminTask(token, async tx=>{
    const {page,query,category,from,to}=filter;
    const rows=await tx.$queryRaw<{
      id:string; action:string; actor:string; resource:string; resourceId:string; createdAt:Date;
    }[]>`
      WITH audit AS (
        SELECT e.id,e.action,a.email AS actor,e.resource_id::text AS "resourceId",
          coalesce(p.name,target.email,e.resource_id::text) AS resource,e.created_at AS "createdAt"
        FROM platform_audit_events e JOIN accounts a ON a.id=e.actor_id
        LEFT JOIN plans p ON p.id=e.resource_id AND left(e.action,5)='PLAN_'
        LEFT JOIN accounts target ON target.id=e.resource_id AND left(e.action,5)<>'PLAN_'
      )
      SELECT * FROM audit WHERE
        (${category}='' OR split_part(action,'_',1)=${category})
        AND (${query}='' OR strpos(lower(actor||' '||resource||' '||action||' '||"resourceId"),lower(${query}))>0)
        AND (${from}='' OR ("createdAt" AT TIME ZONE 'Asia/Jakarta')::date>=nullif(${from},'')::date)
        AND (${to}='' OR ("createdAt" AT TIME ZONE 'Asia/Jakarta')::date<=nullif(${to},'')::date)
      ORDER BY "createdAt" DESC,id DESC LIMIT ${ADMIN_PAGE_SIZE+1} OFFSET ${(page-1)*ADMIN_PAGE_SIZE}`;
    return paginate(rows);
  });
}
