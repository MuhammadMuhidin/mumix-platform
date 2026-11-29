import { conflict, missing } from "@/shared/errors";
import type { Tx } from "@/shared/db";
import type { FinanceCommand } from "./input";
import { one } from "./transaction";
import { voidUnbillableInvoices } from "./billing";

export async function memberChange(
  tx: Tx,
  t: string,
  input: Extract<
    FinanceCommand,
    { action: "MEMBER" | "EDIT_MEMBER" | "LEAVE" | "REJOIN" }
  >,
) {
  if (input.action === "MEMBER") {
    const member = await tx.members.create({
      data: { tenant_id: t, code: input.code, name: input.name },
      select: { id: true },
    });
    await tx.memberships.create({
      data: {
        tenant_id: t,
        member_id: member.id,
        joined_on: new Date(input.joinedOn),
      },
    });
    return member;
  }
  if (input.action === "EDIT_MEMBER") {
    return one(
      await tx.members.updateManyAndReturn({
        where: { tenant_id: t, id: input.id },
        data: { name: input.name, code: input.code },
        select: { id: true },
      }),
    );
  }
  const last = await tx.memberships.findFirst({
    where: { tenant_id: t, member_id: input.id },
    orderBy: { joined_on: "desc" },
  });
  if (!last) throw missing();
  const date = new Date(input.date);
  if (input.action === "LEAVE") {
    if (last.inactive_on || date <= last.joined_on) throw conflict();
    await tx.memberships.updateMany({
      where: { tenant_id: t, id: last.id },
      data: { inactive_on: date },
    });
    await voidUnbillableInvoices(tx, t, input.id);
  } else {
    if (!last.inactive_on || date < last.inactive_on) throw conflict();
    await tx.memberships.create({
      data: { tenant_id: t, member_id: input.id, joined_on: date },
    });
  }
  return { id: input.id };
}
