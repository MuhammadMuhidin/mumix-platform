import type { Tx } from "@/shared/db";
import type { TenantContext } from "@/modules/auth/guards";
import type { FinanceCommand } from "./input";
import { conflict, missing } from "@/shared/errors";

export async function postEntry(
  tx: Tx,
  ctx: TenantContext,
  input: Extract<FinanceCommand, { action: "OPENING" | "DIRECT" | "REVERSE" }>,
) {
  const common = {
    tenant_id: ctx.tenantId,
    actor_id: ctx.userId,
    note: input.note,
    effective_on: new Date(input.date),
  };
  if (input.action === "REVERSE") {
    const original = await tx.ledger_entries.findFirst({
      where: { tenant_id: ctx.tenantId, id: input.id },
    });
    if (!original) throw missing();
    if (
      original.kind === "REVERSAL" ||
      original.kind === "PAYMENT" ||
      common.effective_on < original.effective_on
    )
      throw conflict();
    return tx.ledger_entries.create({
      data: {
        ...common,
        kind: "REVERSAL",
        reversal_of: original.id,
        amount: original.amount,
        direction: original.direction === "INCOME" ? "EXPENSE" : "INCOME",
      },
      select: { id: true },
    });
  }
  let direction = "INCOME";
  if (input.action === "DIRECT") {
    const category = await tx.categories.findFirst({
      where: { tenant_id: ctx.tenantId, id: input.categoryId, archived: false },
    });
    if (!category) throw missing();
    direction = category.direction;
  }
  return tx.ledger_entries.create({
    data: {
      ...common,
      kind: input.action,
      direction,
      amount: BigInt(input.amount),
      category_id: input.action === "DIRECT" ? input.categoryId : null,
    },
    select: { id: true },
  });
}
