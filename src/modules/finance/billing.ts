import type { Tx } from "@/shared/db";
import type { FinanceCommand } from "./input";
import { conflict, missing } from "@/shared/errors";

export async function voidInvoice(tx: Tx, tenant: string, id: string) {
  const invoice = await tx.invoices.findFirst({
    where: { tenant_id: tenant, id },
    select: { paid_by: true, voided_at: true },
  });
  if (!invoice) throw missing();
  if (invoice.paid_by || invoice.voided_at) throw conflict();
  await tx.$executeRaw`UPDATE invoices SET voided_at=clock_timestamp()
    WHERE tenant_id=${tenant}::uuid AND id=${id}::uuid`;
  await tx.proof_tokens.updateMany({
    where: { tenant_id: tenant, invoice_id: id, revoked_at: null },
    data: { revoked_at: new Date() },
  });
  return { id };
}

export function voidUnbillableInvoices(tx: Tx, tenant: string, member: string) {
  return tx.$executeRaw`
    WITH cancelled AS (
      UPDATE invoices i SET voided_at=clock_timestamp()
      WHERE i.tenant_id=${tenant}::uuid AND i.member_id=${member}::uuid
        AND i.paid_by IS NULL AND i.voided_at IS NULL
        AND NOT EXISTS (SELECT FROM memberships m
          WHERE (m.tenant_id,m.member_id)=(i.tenant_id,i.member_id)
            AND m.joined_on<=i.due_on AND (m.inactive_on IS NULL OR m.inactive_on>i.due_on))
      RETURNING tenant_id,id
    )
    UPDATE proof_tokens k SET revoked_at=clock_timestamp() FROM cancelled i
    WHERE (k.tenant_id,k.invoice_id)=(i.tenant_id,i.id) AND k.revoked_at IS NULL`;
}

export async function reissueInvoice(tx: Tx, tenant: string, id: string, rateId: string) {
  const prior = await tx.invoices.findFirst({
    where: { tenant_id: tenant, id },
    select: { voided_at: true },
  });
  if (!prior) throw missing();
  if (!prior.voided_at) throw conflict();
  const [replacement] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO invoices (tenant_id,member_id,contribution_id,period,due_on,rate_id,amount)
    SELECT i.tenant_id,i.member_id,i.contribution_id,i.period,i.due_on,r.id,r.amount
    FROM invoices i
    JOIN LATERAL (SELECT id,amount FROM contribution_rates
      WHERE tenant_id=i.tenant_id AND contribution_id=i.contribution_id AND valid_from<=i.due_on
      ORDER BY valid_from DESC LIMIT 1) r ON r.id=${rateId}::uuid
    WHERE i.tenant_id=${tenant}::uuid AND i.id=${id}::uuid AND i.voided_at IS NOT NULL
      AND EXISTS (SELECT FROM memberships m WHERE (m.tenant_id,m.member_id)=(i.tenant_id,i.member_id)
        AND m.joined_on<=i.due_on AND (m.inactive_on IS NULL OR m.inactive_on>i.due_on))
      AND NOT EXISTS (SELECT FROM invoices newer
        WHERE (newer.tenant_id,newer.member_id,newer.contribution_id,newer.period)=(i.tenant_id,i.member_id,i.contribution_id,i.period)
          AND (newer.voided_at,newer.id)>(i.voided_at,i.id))
    ON CONFLICT (tenant_id,member_id,contribution_id,period) WHERE voided_at IS NULL DO NOTHING
    RETURNING id`;
  if (!replacement) throw conflict();
  return replacement;
}

export async function contributionChange(
  tx: Tx,
  t: string,
  input: Extract<
    FinanceCommand,
    { action: "CONTRIBUTION" | "RATE" | "GENERATE" }
  >,
) {
  if (input.action === "CONTRIBUTION") {
    const contribution = await tx.contribution_types.create({
      data: {
        tenant_id: t,
        name: input.name,
        recurrence: input.recurrence,
        first_due: new Date(input.firstDue),
      },
      select: { id: true },
    });
    await tx.contribution_rates.create({
      data: {
        tenant_id: t,
        contribution_id: contribution.id,
        valid_from: new Date(input.firstDue),
        amount: BigInt(input.amount),
      },
    });
    return contribution;
  }
  const contribution = await tx.contribution_types.findFirst({
    where: { tenant_id: t, id: input.id },
  });
  if (!contribution) throw missing();
  if (input.action === "RATE") {
    if (new Date(input.validFrom) < contribution.first_due) throw conflict();
    return tx.contribution_rates.create({
      data: {
        tenant_id: t,
        contribution_id: input.id,
        valid_from: new Date(input.validFrom),
        amount: BigInt(input.amount),
      },
      select: { id: true },
    });
  }
  // Monthly anniversaries clamp to the last calendar day in shorter months.
  const generated = await tx.$executeRaw`
    WITH schedule AS (
      SELECT c.*, month_start::date AS period FROM contribution_types c
      CROSS JOIN generate_series(${input.period + "-01"}::timestamp,
        ${(input.through ?? input.period) + "-01"}::timestamp, interval '1 month') month_start
      WHERE c.tenant_id=${t}::uuid AND c.id=${input.id}::uuid
    ), dues AS (
      SELECT s.*, least((period + interval '1 month - 1 day')::date,
        period + (extract(day FROM first_due)::int-1)) AS due_on FROM schedule s
    )
    INSERT INTO invoices (tenant_id,member_id,contribution_id,period,due_on,rate_id,amount)
    SELECT d.tenant_id,m.member_id,d.id,d.period,d.due_on,r.id,r.amount
    FROM dues d JOIN memberships m ON m.tenant_id=d.tenant_id AND m.joined_on<=d.due_on
      AND (m.inactive_on IS NULL OR m.inactive_on>d.due_on)
    JOIN LATERAL (SELECT id,amount FROM contribution_rates WHERE tenant_id=d.tenant_id
      AND contribution_id=d.id AND valid_from<=d.due_on ORDER BY valid_from DESC LIMIT 1) r ON true
    WHERE d.due_on>=d.first_due AND (d.recurrence='MONTHLY' OR d.due_on=d.first_due)
      AND NOT EXISTS (SELECT FROM invoices i
        WHERE (i.tenant_id,i.member_id,i.contribution_id,i.period)=(d.tenant_id,m.member_id,d.id,d.period))
    ON CONFLICT (tenant_id,member_id,contribution_id,period) WHERE voided_at IS NULL DO NOTHING`;
  return { id: input.id, generated };
}
