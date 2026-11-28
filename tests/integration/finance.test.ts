import test from "node:test";
import assert from "node:assert/strict";
import { foundation, uid } from "../fixtures";
import { changeFinance } from "../../src/modules/finance/service";
import {
  cashSummary,
  listFinance,
  invoiceYear,
} from "../../src/modules/finance/queries";
import { customerTask } from "../../src/modules/auth/guards";
import { attachReceipt, readReceipt } from "../../src/modules/finance/receipts";
import sharp from "sharp";

test("ledger, idempotensi konkuren, reversal, audit atomik dan isolasi objek", async () => {
  const f = await foundation(),
    a = await f.customer(),
    b = await f.customer();
  const send = (input: Record<string, unknown>, token = a.token) =>
    changeFinance(token, { key: uid(), ...input }, uid());
  const date = "2020-01-02",
    opening = {
      action: "OPENING",
      amount: "9007199254740993",
      note: "Awal",
      date,
      key: uid(),
    };
  const [first, retry] = await Promise.all([send(opening), send(opening)]);
  assert.deepEqual(first, retry);
  await assert.rejects(send({ ...opening, amount: "3" }), { status: 409 });
  await assert.rejects(send({ ...opening, key: uid() }));
  const category = await send({
    action: "CATEGORY",
    name: "Belanja",
    direction: "EXPENSE",
  });
  const direct = {
    action: "DIRECT",
    amount: "25",
    categoryId: category.id,
    date,
    note: "Kertas",
  };
  await assert.rejects(send(direct, b.token), { status: 404 });
  const scope = (await listFinance(a.token, { view: "ledger" })).retryScope;
  await assert.rejects(changeFinance(b.token, { ...direct, key: uid() }, uid(), scope), { status: 409 });
  const expense = await send(direct);
  assert.equal((await cashSummary(a.token)).balance, "9007199254740968");
  const reverse = { action: "REVERSE", id: expense.id, date, note: "Koreksi" };
  await assert.rejects(send(reverse, b.token), { status: 404 });
  await assert.rejects(send({ ...reverse, date: "2019-12-31" }));
  const results = await Promise.allSettled([send(reverse), send(reverse)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const rows = await listFinance(a.token, { view: "ledger" });
  await assert.rejects(
    send({ ...reverse, id: rows.rows.find((r) => r.kind === "REVERSAL")!.id }),
  );
  assert.equal((await cashSummary(a.token)).balance, opening.amount);
  assert.equal((await listFinance(b.token, { view: "ledger" })).rows.length, 0);
  await assert.rejects(cashSummary(f.admin), { status: 403 });
  await assert.rejects(
    changeFinance(a.token, { ...direct, key: uid() }, "invalid"),
  );
  assert.equal((await listFinance(a.token, { view: "ledger" })).rows.length, 3);
  assert.equal(
    (
      await listFinance(a.token, {
        view: "activity",
        q: "ledger_entries.INSERT",
      })
    ).rows.length,
    3,
  );
  await assert.rejects(
    customerTask(
      a.token,
      true,
      (tx, ctx) =>
        tx.$executeRaw`DELETE FROM ledger_entries WHERE tenant_id=${ctx.tenantId}::uuid`,
    ),
  );
  await assert.rejects(
    customerTask(
      a.token,
      true,
      (tx, ctx) =>
        tx.$executeRaw`UPDATE ledger_entries SET amount=1 WHERE tenant_id=${ctx.tenantId}::uuid`,
    ),
  );
  await assert.rejects(
    customerTask(
      a.token,
      true,
      (tx, ctx) =>
        tx.$executeRaw`DELETE FROM tenant_audit_events WHERE tenant_id=${ctx.tenantId}::uuid`,
    ),
  );
});
test("tagihan kalender, celah keanggotaan, tarif snapshot, tunggakan dan halaman SQL", async () => {
  const f = await foundation(),
    a = await f.customer(),
    b = await f.customer();
  const send = (input: Record<string, unknown>) =>
    changeFinance(a.token, { key: uid(), ...input }, uid());
  const member = await send({
    action: "MEMBER",
    name: "Anggota satu",
    code: "001",
    joinedOn: "2024-01-31",
  });
  await send({ action: "LEAVE", id: member.id, date: "2024-03-31" });
  await send({ action: "REJOIN", id: member.id, date: "2024-05-31" });
  const c = await send({
    action: "CONTRIBUTION",
    name: "Rutin",
    recurrence: "MONTHLY",
    amount: "100",
    firstDue: "2024-01-31",
  });
  const gen = (period: string, id = c.id) =>
    send({ action: "GENERATE", id, period });
  for (const p of ["2024-01", "2024-02"])
    assert.equal((await gen(p)).generated, 1);
  await send({
    action: "RATE",
    id: c.id,
    validFrom: "2024-02-01",
    amount: "150",
  });
  assert.equal((await gen("2024-02")).generated, 0);
  for (const p of ["2024-03", "2024-04"])
    assert.equal((await gen(p)).generated, 0);
  assert.equal((await gen("2024-05")).generated, 1);
  const once = await send({
    action: "CONTRIBUTION",
    name: "Acara",
    recurrence: "ONCE",
    amount: "50",
    firstDue: "2024-02-29",
  });
  assert.equal((await gen("2024-02", once.id)).generated, 1);
  assert.equal((await gen("2024-05", once.id)).generated, 0);
  const query = {
    view: "invoices",
    q: "Rutin",
    filter: "OVERDUE",
    sort: "asc",
    limit: 1,
  };
  const page = await listFinance(a.token, { ...query, page: 2 });
  assert.deepEqual(
    [page.rows[0].day, page.rows[0].amount, page.hasNext],
    ["2024-02-29", "100", true],
  );
  assert.equal(
    (await listFinance(a.token, { ...query, page: 3 })).rows[0].amount,
    "150",
  );
  assert.equal((await cashSummary(a.token)).arrears, "400");
  const report = await invoiceYear(a.token, "2024-01");
  assert.equal(report.length, 12);
  assert.deepEqual(report[1], {
    period: "2024-02",
    count: 2,
    amount: "150",
    overdue: "150",
  });
  assert.equal(report[3].amount, "0");
  const range = {
    action: "GENERATE",
    key: uid(),
    id: c.id,
    period: "2024-05",
    through: "2024-07",
  };
  const generated = await Promise.all([send(range), send(range)]);
  assert.deepEqual(
    generated.map((r) => r.generated),
    [2, 2],
  );
  await assert.rejects(send({ ...range, key: uid(), through: "2026-05" }));
  assert.equal((await cashSummary(a.token)).balance, "0");
  assert.equal((await listFinance(b.token, query)).rows.length, 0);
  await assert.rejects(
    changeFinance(
      b.token,
      { action: "GENERATE", key: uid(), id: c.id, period: "2024-01" },
      uid(),
    ),
    { status: 404 },
  );
});
test("bukti privat MinIO dan ClamAV, retry dan larangan akses lintas tenant", async () => {
  const f = await foundation(),
    a = await f.customer(),
    b = await f.customer();
  const original = await changeFinance(
    a.token,
    {
      action: "OPENING",
      key: uid(),
      date: "2024-01-01",
      amount: "5",
      note: "Awal",
    },
    uid(),
  );
  const image = await sharp({
    create: { width: 4, height: 4, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const attach = (token: string, bytes = image) =>
    attachReceipt(token, original.id, uid(), "image/png", bytes);
  await assert.rejects(attach(b.token), { status: 404 });
  await assert.rejects(attach(a.token, Buffer.from("bukan PNG")), {
    status: 415,
  });
  const receipt = await attach(a.token);
  assert.deepEqual(await attach(a.token), receipt);
  assert.equal(
    (await sharp(await readReceipt(a.token, receipt.id)).metadata()).format,
    "jpeg",
  );
  await assert.rejects(readReceipt(b.token, receipt.id), { status: 404 });
  await assert.rejects(readReceipt(f.admin, receipt.id), { status: 403 });
  assert.equal((await cashSummary(a.token)).balance, "5");
});
test("cutoff saldo mengikuti tanggal efektif; saldo awal yang dibalik tetap unik", async () => {
  const f = await foundation(),
    a = await f.customer();
  const post = (input: Record<string, unknown>) =>
    changeFinance(a.token, { key: uid(), ...input }, uid());
  const date = "2020-01-01",
    note = "Uji cutoff";
  const opening = await post({ action: "OPENING", amount: "10", date, note });
  await post({ action: "REVERSE", id: opening.id, date, note: "Koreksi awal" });
  await assert.rejects(post({ action: "OPENING", amount: "2", date, note }));
  const category = await post({
    action: "CATEGORY",
    name: "Penerimaan",
    direction: "INCOME",
  });
  await post({
    action: "DIRECT",
    categoryId: category.id,
    amount: "15",
    date,
    note,
  });
  await post({
    action: "DIRECT",
    categoryId: category.id,
    amount: "20",
    date: "9999-12-31",
    note,
  });
  assert.equal((await cashSummary(a.token)).balance, "15");
  await post({
    action: "EDIT_CATEGORY",
    id: category.id,
    name: "Penerimaan",
    archived: true,
  });
  await assert.rejects(
    post({
      action: "DIRECT",
      categoryId: category.id,
      amount: "1",
      date,
      note,
    }),
    { status: 404 },
  );
  assert.equal(
    (
      await listFinance(a.token, {
        view: "ledger",
        q: note,
        filter: "INCOME",
        period: "2020-01",
      })
    ).rows.length,
    2,
  );
});
