import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/shared/db";
import type { TenantContext } from "@/modules/auth/guards";
import { conflict, Fault, missing } from "@/shared/errors";
import type { FinanceCommand } from "./input";
import { voidUnbillableInvoices } from "./billing";

type Settlement = Extract<FinanceCommand, { action: "PAY" | "APPROVE_PROOF" }>;

async function lockInvoices(tx: Tx, tenant: string, ids: string[]) {
  const rows = await tx.$queryRaw<
    {
      id: string;
      member_id: string;
      amount: bigint;
      paid_by: string | null;
      voided: boolean;
    }[]
  >(Prisma.sql`
    SELECT id,member_id,amount,paid_by,voided_at IS NOT NULL AS voided FROM invoices
    WHERE tenant_id=${tenant}::uuid AND id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY id FOR UPDATE`);
  if (rows.length !== ids.length) throw missing();
  return rows;
}

async function pendingProof(tx: Tx, tenant: string, id: string) {
  const [proof] = await tx.$queryRaw<{ invoice_id: string; status: string }[]>`
    SELECT invoice_id,status FROM payment_proofs
    WHERE tenant_id=${tenant}::uuid AND id=${id}::uuid AND ready FOR UPDATE`;
  if (!proof) throw missing();
  if (proof.status !== "PENDING") throw conflict();
  const links = await tx.$queryRaw<{ invoice_id: string }[]>`SELECT invoice_id FROM proof_invoice_items WHERE tenant_id=${tenant}::uuid AND proof_id=${id}::uuid ORDER BY invoice_id`;
  return { ...proof, invoiceIds: links.length ? links.map(x => x.invoice_id) : [proof.invoice_id] };
}

async function checkCashDate(tx: Tx, tenant: string, date: string) {
  const [row] = await tx.$queryRaw<{ ok: boolean }[]>`
    SELECT ${date}::date <= (clock_timestamp() AT TIME ZONE
      coalesce((SELECT timezone FROM profiles WHERE tenant_id=${tenant}::uuid),'Asia/Jakarta'))::date AS ok`;
  if (!row.ok)
    throw new Fault(400, "Tanggal dana harus hari ini atau sebelumnya.");
}

export async function settle(tx: Tx, ctx: TenantContext, input: Settlement) {
  const t = ctx.tenantId;
  const ids =
    input.action === "PAY"
      ? input.invoiceIds
      : (await pendingProof(tx, t, input.id)).invoiceIds;
  const invoices = await lockInvoices(tx, t, ids);
  const member = invoices[0].member_id;
  if (invoices.some((i) => i.member_id !== member || i.paid_by || i.voided))
    throw conflict();
  await checkCashDate(tx, t, input.date);
  const amount = invoices.reduce((total, i) => total + i.amount, 0n);
  if (amount > 9223372036854775807n)
    throw new Fault(400, "Total pembayaran melampaui batas rupiah.");
  const received = new Date(input.date);
  const payment = await tx.payments.create({
    data: {
      tenant_id: t,
      member_id: member,
      amount,
      received_on: received,
      method: input.action === "PAY" ? input.method : "TRANSFER",
    },
    select: { id: true },
  });
  await tx.payment_allocations.createMany({
    data: invoices.map((i) => ({
      tenant_id: t,
      payment_id: payment.id,
      invoice_id: i.id,
      member_id: member,
      amount: i.amount,
    })),
  });
  await tx.ledger_entries.create({
    data: {
      tenant_id: t,
      actor_id: ctx.userId,
      kind: "PAYMENT",
      direction: "INCOME",
      amount,
      payment_id: payment.id,
      effective_on: received,
      note: "Pembayaran iuran",
    },
  });
  const changed = await tx.invoices.updateMany({
    where: { tenant_id: t, id: { in: ids }, paid_by: null },
    data: { paid_by: payment.id },
  });
  if (changed.count !== ids.length) throw conflict();
  await tx.proof_tokens.updateMany({
    where: { tenant_id: t, invoice_id: { in: ids }, revoked_at: null },
    data: { revoked_at: new Date() },
  });
  if (input.action === "APPROVE_PROOF") {
    const changed =
      await tx.$executeRaw`UPDATE payment_proofs SET status='APPROVED',payment_id=${payment.id}::uuid,
      reviewer_id=${ctx.userId}::uuid,reviewed_at=clock_timestamp()
      WHERE tenant_id=${t}::uuid AND id=${input.id}::uuid AND status='PENDING' AND ready`;
    if (changed !== 1) throw conflict();
  }
  return payment;
}

// One atomic batch, one payment/ledger entry per member; no shared payment across members.
export async function settleBulk(
  tx: Tx,
  ctx: TenantContext,
  input: Extract<FinanceCommand, { action: "BULK_PAY" }>,
) {
  const rows = await lockInvoices(tx, ctx.tenantId, input.invoiceIds);
  if (rows.some((row) => row.paid_by || row.voided)) throw conflict();
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const ids = groups.get(row.member_id) ?? [];
    ids.push(row.id);
    groups.set(row.member_id, ids);
  }
  const paymentIds: string[] = [];
  for (const [, invoiceIds] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const result = await settle(tx, ctx, { ...input, action: "PAY", invoiceIds });
    paymentIds.push(result.id);
  }
  return { id: paymentIds[0], paymentIds };
}

export async function rejectProof(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  reason: string,
) {
  await pendingProof(tx, ctx.tenantId, id);
  await tx.$executeRaw`UPDATE payment_proofs SET status='REJECTED',reason=${reason},
    reviewer_id=${ctx.userId}::uuid,reviewed_at=clock_timestamp() WHERE tenant_id=${ctx.tenantId}::uuid AND id=${id}::uuid`;
  return { id };
}

export async function reversePayment(
  tx: Tx,
  ctx: TenantContext,
  input: Extract<FinanceCommand, { action: "REVERSE_PAYMENT" }>,
) {
  const t = ctx.tenantId;
  const original = await tx.ledger_entries.findFirst({
    where: { tenant_id: t, payment_id: input.id, kind: "PAYMENT" },
  });
  if (!original) throw missing();
  const allocations = await tx.payment_allocations.findMany({
    where: { tenant_id: t, payment_id: input.id },
    select: { invoice_id: true },
  });
  const locked = await lockInvoices(
    tx,
    t,
    allocations.map((a) => a.invoice_id),
  );
  const effective = new Date(input.date);
  if (
    effective < original.effective_on ||
    locked.some((i) => i.paid_by !== input.id)
  )
    throw conflict();
  await checkCashDate(tx, t, input.date);
  const entry = await tx.ledger_entries.create({
    data: {
      tenant_id: t,
      actor_id: ctx.userId,
      payment_id: input.id,
      kind: "REVERSAL",
      direction: "EXPENSE",
      reversal_of: original.id,
      amount: original.amount,
      effective_on: effective,
      note: input.note,
    },
    select: { id: true },
  });
  const reopened = await tx.invoices.updateMany({
    where: { tenant_id: t, paid_by: input.id },
    data: { paid_by: null },
  });
  if (reopened.count !== locked.length) throw conflict();
  await voidUnbillableInvoices(tx, t, locked[0].member_id);
  return entry;
}
