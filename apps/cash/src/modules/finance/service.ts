import { customerTask } from "@/modules/auth/guards";
import { denied, conflict } from "@/shared/errors";
import { digest } from "@/modules/auth/secrets";
import { financeInput } from "./input";
import {
  auditContext,
  fingerprint,
  one,
  reserveRequest,
  type Result,
} from "./transaction";
import { settle, settleBulk, reversePayment, rejectProof } from "./payments";
import { invitationSecret, invoiceInvitation } from "./invitations";
import { changeBooking } from "./bookings";
import { postEntry } from "./ledger";
import { memberChange } from "./members";
import { contributionChange, reissueInvoice, voidInvoice } from "./billing";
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
  retryScope?: string,
): Promise<Result> {
  const input = financeInput.parse(command);
  const result = await customerTask(token, true, async (tx, ctx) => {
    if (retryScope !== undefined && retryScope !== digest("cash-attempt:" + ctx.tenantId)) throw conflict();
    const t = ctx.tenantId,
      hash = fingerprint(input);
    const prior = await reserveRequest(tx, t, input.action, input.key, hash);
    if (prior) return prior;
    await auditContext(tx, ctx, requestId);
    let result;
    switch (input.action) {
      case "BOOK":
      case "CANCEL_BOOKING":
        result = await changeBooking(tx, ctx, input, requestId);
        break;
      case "VOID_INVOICE":
        result = await voidInvoice(tx, t, input.id);
        break;
      case "REISSUE_INVOICE":
        result = await reissueInvoice(tx, t, input.id, input.rateId);
        break;
      case "BULK_PAY":
        result = await settleBulk(tx, ctx, input);
        break;
      case "PAY":
      case "APPROVE_PROOF":
        result = await settle(tx, ctx, input);
        break;
      case "REVERSE_PAYMENT":
        result = await reversePayment(tx, ctx, input);
        break;
      case "REJECT_PROOF":
        result = await rejectProof(tx, ctx, input.id, input.note);
        break;
      case "ISSUE_TOKEN":
      case "REVOKE_TOKEN":
        result = await invoiceInvitation(
          tx,
          t,
          input.id,
          input.action === "ISSUE_TOKEN",
        );
        break;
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
    await tx.finance_requests.update({
      where: {
        tenant_id_operation_key: {
          tenant_id: t,
          operation: input.action,
          key: input.key,
        },
      },
      data: { result },
    });
    return result;
  });
  return input.action === "ISSUE_TOKEN"
    ? { ...result, proofToken: invitationSecret(result.id) }
    : result;
}
