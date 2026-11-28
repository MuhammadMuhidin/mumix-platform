import test from "node:test";
import assert from "node:assert/strict";
import { paymentFixture } from "../payment-fixture";
import { uid, operator } from "../fixtures";
import {
  cashSummary,
  listFinance,
  invoiceYear,
} from "../../src/modules/finance/queries";
import { privateReport } from "../../src/modules/report/service";
import { changePortal } from "../../src/modules/tenant/service";
import { publicPortal } from "../../src/modules/transparency/service";
import { verifyInvitation } from "../../src/modules/finance/proofs";
import { reconcilePayments } from "../../src/modules/finance/reconciliation";
import { customerTask } from "../../src/modules/auth/guards";
import { auditContext } from "../../src/modules/finance/transaction";

test("dua sesi melunasi snapshot, retry, periode depan dan satu reversal penuh", async () => {
  const { a, send, ids, pay, second, snapshot } = await paymentFixture();
  const input = { ...pay, key: uid() };
  const [x, y] = await Promise.all([
    send(input),
    send({ ...input, invoiceIds: [...ids].reverse() }, second),
  ]);
  assert.deepEqual(x, y);
  for (const diff of [
    { method: "TRANSFER" },
    { invoiceIds: [ids[0]] },
    { date: "2020-01-16" },
  ])
    await assert.rejects(send({ ...input, ...diff }), { status: 409 });
  assert.equal((await snapshot()).allocations, 3);
  const [entry] = (await listFinance(a.token, { view: "ledger" })).rows;
  assert.deepEqual(
    [entry.kind, entry.day, entry.amount],
    ["PAYMENT", pay.date, "1300"],
  );
  assert.equal((await cashSummary(a.token)).balance, "1300");
  assert.equal((await cashSummary(a.token)).arrears, "0");
  assert.equal((await invoiceYear(a.token, "2020-01"))[0].overdue, "0");
  assert.equal(
    (await listFinance(a.token, { view: "invoices", filter: "PAID" })).rows
      .length,
    3,
  );
  assert.deepEqual(await reconcilePayments(a.token), { count: 0, issues: [] });
  await assert.rejects(
    send({ action: "REVERSE", id: entry.id, note: "Koreksi", date: pay.date }),
    { status: 409 },
  );
  const reverse = {
    action: "REVERSE_PAYMENT",
    id: x.id,
    date: "2020-01-16",
    note: "Koreksi transfer",
  };
  const results = await Promise.allSettled([
    send(reverse),
    send(reverse, second),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const after = await snapshot();
  assert.deepEqual([after.allocations, after.ledger, after.paid], [3, 2, 0]);
  assert.equal((await cashSummary(a.token)).balance, "0");
  assert.equal((await cashSummary(a.token)).arrears, "300");
  const retries = await Promise.allSettled([
    send({ ...pay, method: "TRANSFER" }),
    send(pay, second),
  ]);
  assert.equal(retries.filter((r) => r.status === "fulfilled").length, 1);
  const final = await snapshot();
  assert.deepEqual(
    [final.payments, final.allocations, final.paid, final.ledger],
    [2, 6, 3, 3],
  );
  assert.deepEqual(await reconcilePayments(a.token), { count: 0, issues: [] });
});

test("anggota berbeda, tagihan asing, tanggal dana mendatang dan nominal client ditolak", async () => {
  const { f, a, contribution, ids, send, pay, snapshot } =
      await paymentFixture(),
    b = await f.customer();
  await send({
    action: "MEMBER",
    name: "Anggota lain",
    code: uid(),
    joinedOn: "2020-01-01",
  });
  await send({ action: "GENERATE", id: contribution.id, period: "2020-01" });
  const other = (
    await listFinance(a.token, { view: "invoices", q: "Anggota lain" })
  ).rows[0].id;
  const before = await snapshot();
  await assert.rejects(send({ ...pay, invoiceIds: [ids[0], other] }), {
    status: 409,
  });
  await assert.rejects(send(pay, b.token), { status: 404 });
  await assert.rejects(send(pay, f.admin), { status: 403 });
  await assert.rejects(send({ ...pay, invoiceIds: [ids[0], ids[0]] }));
  await assert.rejects(send({ ...pay, date: "2099-01-04" }), { status: 400 });
  await assert.rejects(send({ ...pay, amount: "1" }));
  assert.deepEqual(await snapshot(), before);
  const { id } = await send(pay);
  await assert.rejects(
    send(
      { action: "REVERSE_PAYMENT", id, date: pay.date, note: "Koreksi" },
      b.token,
    ),
    { status: 404 },
  );
  assert.deepEqual(await reconcilePayments(b.token), { count: 0, issues: [] });
});

test("gagal sesudah insert payment, ledger, atau saat audit membatalkan seluruh settlement", async () => {
  const { a, pay, send, snapshot } = await paymentFixture();
  const pool = operator();
  const before = await snapshot(),
    key = uid();
  try {
    for (const table of ["payments", "ledger_entries", "tenant_audit_events"]) {
      const request = uid(),
        fn = "failure_" + request.replaceAll("-", "");
      // Only this synthetic request can trip the transient database failpoint.
      await pool.query(`CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'synthetic rollback'; END $$`);
      const condition =
        table === "tenant_audit_events"
          ? " AND NEW.action='invoices.UPDATE'"
          : "";
      try {
        await pool.query(`CREATE TRIGGER ${fn} AFTER INSERT ON ${table} FOR EACH ROW
          WHEN (current_setting('cash.request',true)='${request}' ${condition}) EXECUTE FUNCTION ${fn}()`);
        await assert.rejects(
          send({ ...pay, key }, a.token, request),
          /synthetic rollback/,
        );
        assert.deepEqual(await snapshot(), before);
      } finally {
        await pool.query(`DROP TRIGGER IF EXISTS ${fn} ON ${table}`);
        await pool.query(`DROP FUNCTION ${fn}()`);
      }
    }
    await send({ ...pay, key });
    assert.equal((await snapshot()).ledger, 1);
  } finally {
    await pool.end();
  }
});

test("rekonsiliasi menemukan posting timpang pada snapshot dan constraint menolak commit", async () => {
  const { a, member, snapshot } = await paymentFixture(),
    before = await snapshot();
  let detected = false;
  await assert.rejects(
    customerTask(a.token, true, async (tx, ctx) => {
      await auditContext(tx, ctx, uid());
      const p = await tx.payments.create({
        data: {
          tenant_id: ctx.tenantId,
          member_id: member.id,
          amount: 100n,
          received_on: new Date("2020-01-01"),
          method: "CASH",
        },
      });
      const [row] = await tx.$queryRaw<
        { ledger_mismatch: boolean; allocation_mismatch: boolean }[]
      >`
      SELECT ledger_mismatch,allocation_mismatch FROM payment_integrity WHERE tenant_id=${ctx.tenantId}::uuid AND payment_id=${p.id}::uuid`;
      assert.deepEqual(row, {
        ledger_mismatch: true,
        allocation_mismatch: true,
      });
      detected = true;
    }),
  );
  assert.equal(detected, true);
  assert.deepEqual(await snapshot(), before);
});

test("key yang bersaing dengan payload berbeda hanya menyimpan hasil pemenang", async () => {
  const { send, ids, pay, second, snapshot } = await paymentFixture();
  const key = uid();
  const inputs = [
    { ...pay, key, invoiceIds: [ids[0]] },
    { ...pay, key, invoiceIds: [ids[1]] },
  ];
  const result = await Promise.allSettled([
    send(inputs[0]),
    send(inputs[1], second),
  ]);
  const winner = result.findIndex((r) => r.status === "fulfilled");
  assert.notEqual(winner, -1);
  const loser = result[1 - winner];
  assert(loser.status === "rejected");
  assert.equal(loser.reason.status, 409);
  const replay = await send(inputs[winner]);
  assert.deepEqual(result[winner], { status: "fulfilled", value: replay });
  const state = await snapshot();
  assert.deepEqual(
    [state.payments, state.allocations, state.paid, state.ledger],
    [1, 1, 1, 1],
  );
});

test("pembatalan tagihan mempertahankan snapshot dan memerlukan reversal pembayaran", async () => {
  const { a, f, contribution, send, ids, pay, second } = await paymentFixture();
  const id = ids[0];
  const cancel = { action: "VOID_INVOICE", id, key: uid() };
  const slug = "uji-" + uid();
  const profile = await changePortal(
    a.token,
    { action: "SAVE", name: "Kas uji", slug },
    uid(),
  );
  await changePortal(
    a.token,
    { action: "PUBLISH", profileId: profile.id },
    uid(),
  );
  await changePortal(
    a.token,
    {
      action: "VISIBILITY",
      profileId: profile.id,
      visibility: {
        show_balance: false,
        show_movements: false,
        show_transactions: false,
        show_contributions: true,
        show_payment_status: true,
        show_reports: true,
        allow_proofs: true,
      },
    },
    uid(),
  );
  const payment = await send({ ...pay, invoiceIds: [id] });
  await assert.rejects(send(cancel), { status: 409 });
  await send({
    action: "REVERSE_PAYMENT",
    id: payment.id,
    date: pay.date,
    note: "Koreksi",
  });
  const invitation = await send({ action: "ISSUE_TOKEN", id });
  await verifyInvitation(slug, invitation.proofToken!);
  await assert.rejects(send(cancel, (await f.customer()).token), {
    status: 404,
  });
  const [first, replay] = await Promise.all([
    send(cancel),
    send(cancel, second),
  ]);
  assert.deepEqual(first, replay);
  await assert.rejects(verifyInvitation(slug, invitation.proofToken!), {
    status: 404,
  });
  await assert.rejects(send({ ...cancel, key: uid() }), { status: 409 });
  await assert.rejects(send({ action: "ISSUE_TOKEN", id }), { status: 409 });
  await assert.rejects(send(pay), { status: 409 });
  assert.equal(
    (await send({ action: "GENERATE", id: contribution.id, period: "2020-01" }))
      .generated,
    0,
  );
  const report = await privateReport(a.token, { month: "2020-01" });
  assert.equal(report.invoices[0].status, "VOID");
  assert.equal(report.invoices[0].amount, "300");
  assert.equal(report.totals.billed, "0");
  assert.equal((await cashSummary(a.token)).arrears, "0");
  assert.equal((await invoiceYear(a.token, "2020-01"))[0].count, 0);
  assert.equal(
    (await publicPortal(slug, uid(), { month: "2020-01" })).data?.contributions
      ?.billed,
    "0",
  );
  assert.equal(report.totals.closing, "0");
  assert.deepEqual(await reconcilePayments(a.token), { count: 0, issues: [] });
});
