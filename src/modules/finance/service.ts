import { customerTask } from "@/modules/auth/guards";
import { denied } from "@/shared/errors";
import { financeInput } from "./input";
import {
  auditContext,
  fingerprint,
  one,
  replay,
  type Result,
} from "./transaction";
import { postEntry } from "./ledger";
import { memberChange } from "./members";
import { contributionChange } from "./billing";
import type { Tx } from "@/shared/db";
import type { TenantContext } from "@/modules/auth/guards";

export function financeRead<T>(
  token: string | undefined,
  work: (tx: Tx, ctx: TenantContext) => Promise<T>,
) {
  return customerTask(token, false, (tx, ctx) => {
    if (ctx.state !== "ACTIVE" && ctx.state !== "EXPIRED") throw denied();
    return work(tx, ctx);
  });
}
export async function changeFinance(
  token: string | undefined,
  command: unknown,
  requestId: string,
): Promise<Result> {
  const input = financeInput.parse(command);
  return customerTask(token, true, async (tx, ctx) => {
    const t = ctx.tenantId,
      hash = fingerprint(input);
    const prior = await replay(tx, t, input.action, input.key, hash);
    if (prior) return prior;
    await auditContext(tx, ctx, requestId);
    let result;
    switch (input.action) {
      case "MEMBER":
      case "EDIT_MEMBER":
      case "LEAVE":
      case "REJOIN":
        result = await memberChange(tx, t, input);
        break;
      case "OPENING":
      case "DIRECT":
      case "REVERSE":
        result = await postEntry(tx, ctx, input);
        break;
      case "CATEGORY":
        result = await tx.categories.create({
          data: { tenant_id: t, direction: input.direction, name: input.name },
          select: { id: true },
        });
        break;
      case "EDIT_CATEGORY":
        result = one(
          await tx.categories.updateManyAndReturn({
            where: { tenant_id: t, id: input.id },
            data: { name: input.name, archived: input.archived },
            select: { id: true },
          }),
        );
        break;
      case "CONTRIBUTION":
      case "RATE":
      case "GENERATE":
        result = await contributionChange(tx, t, input);
        break;
    }
    await tx.finance_requests.create({
      data: {
        tenant_id: t,
        operation: input.action,
        key: input.key,
        fingerprint: hash,
        result,
      },
    });
    return result;
  });
}
