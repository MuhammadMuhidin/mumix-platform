import { foundation, label, uid } from "./fixtures";
import { changeFinance } from "../src/modules/finance/service";
import { listFinance } from "../src/modules/finance/queries";
import { customerTask } from "../src/modules/auth/guards";
import { login } from "../src/modules/auth/service";

export async function paymentFixture() {
  const f = await foundation(),
    a = await f.customer();
  const send = (
    input: Record<string, unknown>,
    token = a.token,
    requestId: string = uid(),
  ) => changeFinance(token, { key: uid(), ...input }, requestId);
  const member = await send({
    action: "MEMBER",
    name: "Anggota sintetis",
    code: label(),
    joinedOn: "2020-01-01",
  });
  const contribution = await send({
    action: "CONTRIBUTION",
    name: "Iuran",
    recurrence: "MONTHLY",
    firstDue: "2020-01-10",
    amount: "300",
  });
  await send({ action: "GENERATE", id: contribution.id, period: "2020-01" });
  await send({
    action: "RATE",
    id: contribution.id,
    validFrom: "2099-01-01",
    amount: "500",
  });
  await send({
    action: "GENERATE",
    id: contribution.id,
    period: "2099-01",
    through: "2099-02",
  });
  const { rows } = await listFinance(a.token, {
    view: "invoices",
    sort: "asc",
  });
  const ids = rows.map((r) => r.id);
  const pay = {
    action: "PAY",
    method: "CASH",
    date: "2020-01-15",
    invoiceIds: ids,
  };
  const second = (await login(a.email, a.password, label())).token;
  const snapshot = () =>
    customerTask(a.token, false, async (tx, ctx) => {
      const where = { tenant_id: ctx.tenantId };
      return {
        payments: await tx.payments.count({ where }),
        allocations: await tx.payment_allocations.count({ where }),
        paid: await tx.invoices.count({
          where: { ...where, paid_by: { not: null } },
        }),
        ledger: await tx.ledger_entries.count({ where }),
        audit: await tx.tenantAudit.count({ where }),
        requests: await tx.finance_requests.count({ where }),
      };
    });
  return { f, a, member, contribution, send, ids, pay, second, snapshot };
}

export async function enableProofs(token: string, profileId: string, enabled = true) {
  const { changePortal, portalSettings } = await import("../src/modules/tenant/service");
  return changePortal(token, {
    action: "VISIBILITY", profileId,
    expectedVisibility: (await portalSettings(token))!.visibilityVersion,
    visibility: {
      show_balance: false, show_movements: false, show_transactions: false,
      show_contributions: false, show_payment_status: false, show_reports: false,
      allow_proofs: enabled,
    },
  }, uid());
}
