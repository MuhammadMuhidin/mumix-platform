import { Prisma } from "@/generated/prisma/client";
import { financeRead } from "./service";
import { listInput, type FinanceView } from "./input";
import type { Tx } from "@/shared/db";
import { digest } from "@/modules/auth/secrets";

export function localDate(instant: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}
async function calendar(tx: Tx, t: string) {
  const profile = await tx.profile.findUnique({
    where: { tenant_id: t },
    select: { timezone: true },
  });
  const timezone = profile?.timezone ?? "Asia/Jakarta";
  const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  return { timezone, today: localDate(now, timezone) };
}
export function cashSummary(token: string | undefined) {
  return financeRead(token, async (tx, ctx) => {
    const t = ctx.tenantId,
      { today, timezone } = await calendar(tx, t);
    const [row] = await tx.$queryRaw<
      { balance: string; income: string; expense: string; arrears: string }[]
    >`SELECT closing AS balance,income,expense,arrears
      FROM cash_report_totals(${t}::uuid,date_trunc('month',${today}::date)::date,${today}::date,${today}::date)`;
    return { ...row, today, timezone };
  });
}

export type ListRow = {
  id: string;
  label: string;
  detail: string;
  status: string;
  day: string;
  amount?: string;
  code?: string;
  arrears?: string;
  currentRate?: string;
  archived?: boolean;
  reversed?: boolean;
  receipt?: string;
  publicEntry?: boolean;
  original?: string;
  kind?: string;
  inactive?: string;
  nextJoin?: string;
  canRejoin?: boolean;
  nextMembershipDate?: string;
  scheduledMembership?: boolean;
  memberId?: string;
  reissueRate?: string;
  reissueAmount?: string;
  invitation?: boolean;
  publicDescription?: string;
  bookingId?: string;
  invoiceId?: string;
  reason?: string;
  actor?: string;
  request?: string;
};
function projection(view: FinanceView, t: string, today: string, timezone: string) {
  const tenant = Prisma.sql`${t}::uuid`,
    asOf = Prisma.sql`${today}::date`;
  switch (view) {
    case "ledger":
      return Prisma.sql`SELECT e.id,e.note AS label,coalesce(c.name,'') AS detail,e.direction AS status,
      e.effective_on::text AS day,e.amount::text AS amount,e.kind,e.reversal_of AS original,
      EXISTS(SELECT FROM ledger_entries r WHERE r.tenant_id=e.tenant_id AND r.reversal_of=e.id) AS reversed,
      EXISTS(SELECT FROM public_entries p WHERE p.tenant_id=e.tenant_id AND p.entry_id=e.id AND p.visible) AS "publicEntry",
      (SELECT description FROM public_entries p WHERE p.tenant_id=e.tenant_id AND p.entry_id=e.id) AS "publicDescription",
      (SELECT id FROM receipts a WHERE a.tenant_id=e.tenant_id AND a.entry_id=e.id AND a.stored) AS receipt
      FROM ledger_entries e LEFT JOIN categories c ON c.tenant_id=e.tenant_id AND c.id=e.category_id WHERE e.tenant_id=${tenant}`;
    case "members":
      return Prisma.sql`SELECT m.id,m.name AS label,m.code AS detail,m.code,
      (SELECT coalesce(sum(i.amount),0)::text FROM invoices i WHERE i.tenant_id=m.tenant_id AND i.member_id=m.id AND i.voided_at IS NULL AND i.paid_by IS NULL AND i.due_on<${asOf}) AS arrears,
      CASE WHEN current.joined_on IS NULL THEN 'UPCOMING'
        WHEN current.inactive_on IS NULL OR current.inactive_on>${asOf} THEN 'ACTIVE' ELSE 'INACTIVE' END AS status,
      coalesce(current.joined_on,next.joined_on)::text AS day,
      (CASE WHEN current.joined_on IS NULL THEN next.inactive_on ELSE current.inactive_on END)::text AS inactive,
      next.joined_on::text AS "nextJoin", last.inactive_on IS NOT NULL AS "canRejoin",
      greatest(${asOf},coalesce(last.inactive_on,last.joined_on+1))::text AS "nextMembershipDate",
      (CASE WHEN last.inactive_on IS NOT NULL THEN last.inactive_on>${asOf} ELSE last.joined_on>${asOf} END) AS "scheduledMembership"
      FROM members m
      JOIN LATERAL (SELECT joined_on,inactive_on FROM memberships WHERE (tenant_id,member_id)=(m.tenant_id,m.id)
        ORDER BY joined_on DESC LIMIT 1) last ON true
      LEFT JOIN LATERAL (SELECT joined_on,inactive_on FROM memberships WHERE (tenant_id,member_id)=(m.tenant_id,m.id)
        AND joined_on<=${asOf} ORDER BY joined_on DESC LIMIT 1) current ON true
      LEFT JOIN LATERAL (SELECT joined_on,inactive_on FROM memberships WHERE (tenant_id,member_id)=(m.tenant_id,m.id)
        AND joined_on>${asOf} ORDER BY joined_on LIMIT 1) next ON true
      WHERE m.tenant_id=${tenant}`;
    case "categories":
      return Prisma.sql`SELECT id,name AS label, direction AS detail,CASE WHEN archived THEN 'ARCHIVED' ELSE direction END AS status,
      '' AS day,archived FROM categories WHERE tenant_id=${tenant}`;
    case "contributions":
      return Prisma.sql`SELECT c.id,c.name AS label,'' AS detail,c.recurrence AS status,c.first_due::text AS day,
      (SELECT r.amount::text FROM contribution_rates r WHERE r.tenant_id=c.tenant_id AND r.contribution_id=c.id AND r.valid_from<=${asOf} ORDER BY valid_from DESC LIMIT 1) AS "currentRate"
      FROM contribution_types c WHERE c.tenant_id=${tenant}`;
    case "rates":
      return Prisma.sql`SELECT r.id,c.name AS label,'' AS detail,c.recurrence AS status,r.valid_from::text AS day,r.amount::text AS amount
      FROM contribution_rates r JOIN contribution_types c ON c.tenant_id=r.tenant_id AND c.id=r.contribution_id WHERE r.tenant_id=${tenant}`;
    case "invoices":
      return Prisma.sql`SELECT i.id,m.name AS label,m.code||' · '||c.name AS detail,
      m.code,m.id AS "memberId",EXISTS(SELECT FROM proof_tokens k WHERE k.tenant_id=i.tenant_id AND k.invoice_id=i.id AND k.revoked_at IS NULL AND k.expires_at>clock_timestamp()) AS invitation,
      CASE WHEN i.voided_at IS NOT NULL THEN 'VOID' WHEN i.paid_by IS NOT NULL THEN 'PAID' WHEN i.due_on<${asOf} THEN 'OVERDUE' ELSE 'UNPAID' END AS status,i.due_on::text AS day,i.amount::text AS amount,
      (SELECT b.id FROM invoice_bookings b WHERE b.tenant_id=i.tenant_id AND b.invoice_id=i.id AND b.cancelled_at IS NULL AND i.paid_by IS NULL AND i.voided_at IS NULL) AS "bookingId",
      replacement.id AS "reissueRate",replacement.amount::text AS "reissueAmount"
      FROM invoices i JOIN members m ON m.tenant_id=i.tenant_id AND m.id=i.member_id
      JOIN contribution_types c ON c.tenant_id=i.tenant_id AND c.id=i.contribution_id
      LEFT JOIN LATERAL (SELECT r.id,r.amount FROM contribution_rates r
        WHERE (r.tenant_id,r.contribution_id)=(i.tenant_id,i.contribution_id) AND r.valid_from<=i.due_on
          AND i.voided_at IS NOT NULL
          AND EXISTS (SELECT FROM memberships h WHERE (h.tenant_id,h.member_id)=(i.tenant_id,i.member_id)
            AND h.joined_on<=i.due_on AND (h.inactive_on IS NULL OR h.inactive_on>i.due_on))
          AND NOT EXISTS (SELECT FROM invoices newer
            WHERE (newer.tenant_id,newer.member_id,newer.contribution_id,newer.period)=(i.tenant_id,i.member_id,i.contribution_id,i.period)
              AND (newer.voided_at IS NULL OR (newer.voided_at,newer.id)>(i.voided_at,i.id)))
        ORDER BY r.valid_from DESC LIMIT 1) replacement ON true
      WHERE i.tenant_id=${tenant}`;
    case "payments":
      return Prisma.sql`SELECT p.id,m.name AS label,m.code||' · '||string_agg(c.name||' '||to_char(i.period,'YYYY-MM'),', ' ORDER BY i.period,i.id) AS detail,
        p.method AS status,p.received_on::text AS day,p.amount::text AS amount,
        EXISTS(SELECT FROM ledger_entries r WHERE r.tenant_id=p.tenant_id AND r.payment_id=p.id AND r.kind='REVERSAL') AS reversed
        FROM payments p JOIN members m ON (m.tenant_id,m.id)=(p.tenant_id,p.member_id)
        JOIN payment_allocations a ON (a.tenant_id,a.payment_id)=(p.tenant_id,p.id)
        JOIN invoices i ON (i.tenant_id,i.id)=(a.tenant_id,a.invoice_id)
        JOIN contribution_types c ON (c.tenant_id,c.id)=(i.tenant_id,i.contribution_id)
        WHERE p.tenant_id=${tenant} GROUP BY p.id,m.id`;
    case "proofs":
      return Prisma.sql`SELECT f.id,m.name AS label,m.code||' · '||details.names AS detail,
        f.status,(f.created_at AT TIME ZONE ${timezone})::date::text AS day,details.amount,f.reason
        FROM payment_proofs f JOIN invoices anchor ON (anchor.tenant_id,anchor.id)=(f.tenant_id,f.invoice_id)
        JOIN members m ON (m.tenant_id,m.id)=(anchor.tenant_id,anchor.member_id)
        CROSS JOIN LATERAL (
          SELECT string_agg(c.name||' '||to_char(i.period,'YYYY-MM'),', ' ORDER BY i.period,i.id) AS names,sum(i.amount)::text AS amount
          FROM invoices i JOIN contribution_types c ON (c.tenant_id,c.id)=(i.tenant_id,i.contribution_id)
          WHERE i.tenant_id=f.tenant_id AND (i.id=f.invoice_id OR EXISTS (SELECT FROM proof_invoice_items x
           WHERE (x.tenant_id,x.proof_id,x.invoice_id)=(f.tenant_id,f.id,i.id)))
        ) details WHERE f.tenant_id=${tenant} AND f.ready`;
    case "bookings":
      return Prisma.sql`SELECT b.id,i.id AS "invoiceId",m.id AS "memberId",m.code,m.name AS label,m.code||' · '||c.name AS detail,
        CASE WHEN b.cancelled_at IS NOT NULL OR i.voided_at IS NOT NULL THEN 'VOID' WHEN i.paid_by IS NOT NULL THEN 'PAID' ELSE 'BOOKED' END AS status,
        i.due_on::text AS day,i.amount::text AS amount
        FROM invoice_bookings b JOIN invoices i ON (i.tenant_id,i.id)=(b.tenant_id,b.invoice_id)
        JOIN members m ON (m.tenant_id,m.id)=(i.tenant_id,i.member_id)
        JOIN contribution_types c ON (c.tenant_id,c.id)=(i.tenant_id,i.contribution_id)
        WHERE b.tenant_id=${tenant}`;
    case "activity":
      return Prisma.sql`SELECT id,action AS label,coalesce(resource_id,profile_id)::text AS detail,actor_id AS actor, request_id AS request,
      '' AS status,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS day
      FROM tenant_audit_events WHERE tenant_id=${tenant}`;
  }
}
export function listFinance(token: string | undefined, query: unknown) {
  const params = listInput.parse(query);
  return financeRead(token, async (tx, ctx) => {
    const { today, timezone } = await calendar(tx, ctx.tenantId);
    const base = projection(params.view, ctx.tenantId, today, timezone);
    const order = params.sort === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const sortColumn = ["members", "categories", "contributions"].includes(
      params.view,
    )
      ? Prisma.sql`label`
      : Prisma.sql`day`;
    const rows = await tx.$queryRaw<ListRow[]>(Prisma.sql`
      SELECT * FROM (${base}) v WHERE (${params.filter}='' OR status=${params.filter} OR (${params.view}='invoices' AND ${params.filter}='OPEN' AND status IN ('UNPAID','OVERDUE')))
        AND (${params.period}='' OR left(day,7)=${params.period})
        AND strpos(lower(label||' '||detail),lower(${params.q}))>0
      ORDER BY ${sortColumn} ${order},id ${order} LIMIT ${params.limit + 1} OFFSET ${(params.page - 1) * params.limit}`);
    const totals = ["payments","proofs","bookings","ledger","invoices"].includes(params.view) ? await tx.$queryRaw<{status:string;count:number;amount:string}[]>(Prisma.sql`SELECT status,count(*)::int AS count,coalesce(sum(amount::numeric),0)::text AS amount FROM (${base}) v WHERE (${params.period}='' OR left(day,7)=${params.period}) AND strpos(lower(label||' '||detail),lower(${params.q}))>0 GROUP BY status ORDER BY status`) : [];
    return {
      totals,
      rows: rows.slice(0, params.limit),
      hasNext: rows.length > params.limit,
      page: params.page,
      today,
      timezone,
      writable: ctx.state === "ACTIVE",
      retryScope: digest("cash-attempt:" + ctx.tenantId),
    };
  });
}

export function invoiceYear(token: string | undefined, month?: string) {
  return financeRead(token, async (tx, ctx) => {
    const { today } = await calendar(tx, ctx.tenantId);
    const start = (month || today).slice(0, 4) + "-01-01";
    return tx.$queryRaw<
      { period: string; count: number; amount: string; overdue: string }[]
    >`
      WITH months AS (SELECT generate_series(${start}::timestamp,
        ${start}::timestamp + interval '11 months',interval '1 month')::date AS period)
      SELECT to_char(m.period,'YYYY-MM') AS period,count(i.id)::int AS count,
        coalesce(sum(i.amount),0)::text AS amount,
        coalesce(sum(i.amount) FILTER (WHERE i.paid_by IS NULL AND i.due_on<${today}::date),0)::text AS overdue
      FROM months m LEFT JOIN invoices i ON i.tenant_id=${ctx.tenantId}::uuid AND i.period=m.period AND i.voided_at IS NULL
      GROUP BY m.period ORDER BY m.period`;
  });
}
