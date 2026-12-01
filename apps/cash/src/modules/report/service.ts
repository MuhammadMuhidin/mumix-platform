import { financeRead } from "@/modules/finance/service";
import { localDate } from "@/modules/finance/queries";
import { Fault } from "@/shared/errors";
import type { Tx } from "@/shared/db";
import { resolvePeriod, type Period, type PeriodQuery } from "./period";

type LedgerRow = {
  day: string;
  amount: string;
  direction: string;
  kind: string;
  note: string;
};
type InvoiceRow = {
  day: string;
  period: string;
  member: string;
  contribution: string;
  amount: string;
  status: string;
};
type PaymentRow = {
  day: string;
  member: string;
  method: string;
  amount: string;
  status: string;
};
type Totals = {
  opening: string;
  closing: string;
  income: string;
  expense: string;
  billed: string;
  paid: string;
  unpaid: string;
  period_arrears: string;
  arrears: string;
};

export type PrivateReport = Period & {
  asOf: Date;
  timezone: string;
  totals: Totals;
  ledger: LedgerRow[];
  invoices: InvoiceRow[];
  payments: PaymentRow[];
};

const rowLimit = 5000;

async function reportSnapshot(
  tx: Tx,
  t: string,
  period: Period,
  today: string,
) {
  const [snapshot] = await tx.$queryRaw<
    Pick<PrivateReport, "totals" | "ledger" | "invoices" | "payments">[]
  >`
    SELECT to_jsonb(totals) AS totals,
      (SELECT coalesce(jsonb_agg(to_jsonb(e) - 'id' ORDER BY e.day,e.id),'[]') FROM (
        SELECT id,effective_on::text AS day,amount::text,direction,kind,note
        FROM ledger_entries WHERE tenant_id=${t}::uuid AND effective_on BETWEEN ${period.from}::date AND ${period.to}::date
        ORDER BY effective_on,id LIMIT ${rowLimit + 1}
      ) e) AS ledger,
      (SELECT coalesce(jsonb_agg(to_jsonb(i) - 'id' ORDER BY i.day,i.id),'[]') FROM (
        SELECT i.id,i.due_on::text AS day,to_char(i.period,'YYYY-MM') AS period,m.name AS member,c.name AS contribution,
          i.amount::text,CASE WHEN i.voided_at IS NOT NULL THEN 'VOID' WHEN i.paid_by IS NOT NULL THEN 'PAID' WHEN i.due_on<${today}::date THEN 'OVERDUE' ELSE 'UNPAID' END AS status
        FROM invoices i JOIN members m ON (m.tenant_id,m.id)=(i.tenant_id,i.member_id)
        JOIN contribution_types c ON (c.tenant_id,c.id)=(i.tenant_id,i.contribution_id)
        WHERE i.tenant_id=${t}::uuid AND i.due_on BETWEEN ${period.from}::date AND ${period.to}::date
        ORDER BY i.due_on,i.id LIMIT ${rowLimit + 1}
      ) i) AS invoices,
      (SELECT coalesce(jsonb_agg(to_jsonb(p) - 'id' ORDER BY p.day,p.id),'[]') FROM (
        SELECT e.id,e.effective_on::text AS day,m.name AS member,p.method,e.amount::text,e.kind AS status
        FROM ledger_entries e JOIN payments p ON (p.tenant_id,p.id)=(e.tenant_id,e.payment_id)
        JOIN members m ON (m.tenant_id,m.id)=(p.tenant_id,p.member_id)
        WHERE e.tenant_id=${t}::uuid AND e.effective_on BETWEEN ${period.from}::date AND ${period.to}::date
        ORDER BY e.effective_on,e.id LIMIT ${rowLimit + 1}
      ) p) AS payments
    FROM cash_report_totals(${t}::uuid,${period.from}::date,${period.to}::date,${today}::date) totals`;
  if (
    [snapshot.ledger, snapshot.invoices, snapshot.payments].some(
      (rows) => rows.length > rowLimit,
    )
  )
    throw new Fault(
      422,
      "Periode memuat lebih dari 5.000 baris dalam satu bagian. Pilih rentang yang lebih pendek.",
    );
  return snapshot;
}

export function privateReport(
  token: string | undefined,
  query: PeriodQuery,
  preset?: "today"|"this-month"|"last-month",
): Promise<PrivateReport> {
  return financeRead(token, async (tx, ctx) => {
    const profile = await tx.profile.findUnique({
      where: { tenant_id: ctx.tenantId },
      select: { timezone: true },
    });
    const timezone = profile?.timezone ?? "Asia/Jakarta";
    const [{ asOf }] = await tx.$queryRaw<
      { asOf: Date }[]
    >`SELECT clock_timestamp() AS "asOf"`;
    const today = localDate(asOf, timezone);
    const previous=new Date(today.slice(0,7)+"-01T00:00:00Z");
    previous.setUTCMonth(previous.getUTCMonth()-1);
    const chosen=preset==="today"?{from:today,to:today}:preset==="this-month"?{month:today.slice(0,7)}:preset==="last-month"?{month:previous.toISOString().slice(0,7)}:query;
    const period = resolvePeriod(chosen, today);
    return {
      ...period,
      timezone,
      asOf,
      ...(await reportSnapshot(tx, ctx.tenantId, period, today)),
    };
  });
}
