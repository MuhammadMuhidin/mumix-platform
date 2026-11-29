import { financeRead } from "./service";

export function reconcilePayments(token: string | undefined) {
  return financeRead(token, async (tx, ctx) => {
    const issues = await tx.$queryRaw<
      {
        payment_id: string;
        paid: string;
        allocated: string;
        income: string | null;
        reversal: string | null;
        allocation_mismatch: boolean;
        invoice_mismatch: boolean;
        ledger_mismatch: boolean;
        reversal_mismatch: boolean;
        total: number;
      }[]
    >`
      SELECT payment_id,paid::text,allocated::text,income::text,reversal::text,
        allocation_mismatch,invoice_mismatch,ledger_mismatch,reversal_mismatch,count(*) OVER()::int AS total
      FROM payment_integrity WHERE tenant_id=${ctx.tenantId}::uuid
        AND (allocation_mismatch OR invoice_mismatch OR ledger_mismatch OR reversal_mismatch)
      ORDER BY payment_id LIMIT 50`;
    return { count: issues[0]?.total ?? 0, issues };
  });
}
