import test from "node:test";
import assert from "node:assert/strict";
import { foundation, operator, label, uid } from "../fixtures";
import { changePortal, portalSettings } from "@/modules/tenant/service";
import { login } from "@/modules/auth/service";
import { publicPortal, previewPortal } from "@/modules/transparency/service";
import { changeFinance } from "@/modules/finance/service";
import { cashSummary } from "@/modules/finance/queries";
import { privateReport } from "@/modules/report/service";
import { privateDocument, publicDocument } from "@/modules/report/document";
import { renderCsv } from "@/modules/report/export";
import { db } from "@/shared/db";

const all = {
  show_balance: true,
  show_movements: true,
  show_transactions: true,
  show_contributions: true,
  show_payment_status: true,
  show_reports: true,
  allow_proofs: true,
};

test("snapshot laporan eksak mengikuti tanggal ledger, tagihan asli dan reversal", async () => {
  const f = await foundation();
  const a = await f.customer();
  const send = (input: Record<string, unknown>) =>
    changeFinance(a.token, { key: uid(), ...input }, uid());
  const opening = await send({
    action: "OPENING",
    date: "2023-01-03",
    amount: "9223372036854775807",
    note: "= 1 + 1",
  });
  const income = await send({
    action: "CATEGORY",
    name: "Dana masuk",
    direction: "INCOME",
  });
  await send({
    action: "DIRECT",
    categoryId: income.id,
    date: "2023-02-02",
    amount: "300",
    note: "Donasi sintetis",
  });
  await send({
    action: "REVERSE",
    id: opening.id,
    date: "2023-03-01",
    note: "Pembalikan saldo awal",
  });
  await send({
    action: "MEMBER",
    name: "Nama Privat",
    code: "PRIVAT-1",
    joinedOn: "2023-01-01",
  });
  const contribution = await send({
    action: "CONTRIBUTION",
    name: "Iuran uji",
    recurrence: "MONTHLY",
    firstDue: "2023-02-13",
    amount: "125",
  });
  await send({ action: "GENERATE", id: contribution.id, period: "2023-02" });

  const january = await privateReport(a.token, { month: "2023-01" });
  assert.equal(january.totals.closing, "9223372036854775807");
  const csv = renderCsv(privateDocument(january));
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"\'= 1 + 1"'));
  assert.ok(csv.includes('"\'9223372036854775807"'));
  const february = await privateReport(a.token, {
    from: "2023-02-01",
    to: "2023-02-28",
  });
  assert.equal(february.totals.opening, "9223372036854775807");
  assert.equal(february.totals.closing, "9223372036854776107");
  assert.equal(february.totals.period_arrears, "125");
  assert.equal(february.payments.length, 0);
  assert.equal(february.invoices[0].status, "OVERDUE");
  const march = await privateReport(a.token, { month: "2023-03" });
  assert.equal(march.totals.expense, "9223372036854775807");
  assert.equal(march.ledger[0].kind, "REVERSAL");
  assert.equal(march.totals.closing, "300");

  const overview = await cashSummary(a.token);
  const month = await privateReport(a.token, {});
  assert.equal(overview.balance, month.totals.closing);
  assert.equal(overview.income, month.totals.income);
  assert.equal(overview.expense, month.totals.expense);
  assert.equal(overview.arrears, month.totals.arrears);
  await assert.rejects(privateReport(f.admin, {}), { status: 403 });
  const b = await f.customer();
  assert.equal(
    (await privateReport(b.token, { month: "2023-02" })).ledger.length,
    0,
  );
});

test("preview dan laporan publik membatasi field, tenant, visibilitas dan masa aktif", async () => {
  const f = await foundation();
  const a = await f.customer();
  const b = await f.customer();
  const slug = "kas-fase4-" + label();
  const profile = await changePortal(
    a.token,
    { action: "SAVE", slug, name: "Kas sintetis" },
    uid(),
  );
  const mutation = (input: Record<string, unknown>) =>
    changeFinance(a.token, { key: uid(), ...input }, uid());
  const today = (await cashSummary(a.token)).today;
  const entry = await mutation({
    action: "OPENING",
    date: today,
    amount: "250",
    note: "RAHASIA-CATATAN",
  });
  await mutation({
    action: "MEMBER",
    name: "RAHASIA-ANGGOTA",
    code: "RAHASIA-KODE",
    joinedOn: today,
  });
  await changePortal(
    b.token,
    { action: "SAVE", slug: slug + "-b", name: "Kas lain" },
    uid(),
  );
  await assert.rejects(
    changePortal(
      b.token,
      { action: "PUBLIC_ENTRY", entryId: entry.id, visible: true },
      uid(),
    ),
    { status: 404 },
  );
  await assert.rejects(
    changePortal(
      b.token,
      { action: "VISIBILITY", profileId: profile.id, expectedVisibility: "0".repeat(64), visibility: all },
      uid(),
    ),
    { status: 404 },
  );
  await changePortal(
    a.token,
    { action: "PUBLIC_ENTRY", entryId: entry.id, visible: true },
    uid(),
  );
  const proposed = await previewPortal(a.token, all);
  assert.equal(proposed.data?.balance, "250");
  assert.equal((await previewPortal(a.token)).data, undefined);
  await assert.rejects(publicPortal(slug, label()), { status: 404 });
  await changePortal(
    a.token,
    { action: "PUBLISH", profileId: profile.id },
    uid(),
  );
  assert.deepEqual(await publicPortal(slug, label()), {
    name: "Kas sintetis",
    slug,
  });
  await assert.rejects(publicPortal(slug, label(), {}), { status: 404 });
  await changePortal(
    a.token,
    { action: "VISIBILITY", profileId: profile.id, expectedVisibility: (await portalSettings(a.token))!.visibilityVersion, visibility: all },
    uid(),
  );

  const publicReport = await publicPortal(slug, label(), {
    from: today,
    to: today,
  });
  assert.ok(publicReport.period);
  assert.deepEqual(publicReport.data, proposed.data);
  assert.deepEqual(publicReport.data?.transactions, [
    { day: today, kind: "OPENING", direction: "INCOME", amount: "250" },
  ]);
  assert.doesNotMatch(
    JSON.stringify(publicReport),
    /RAHASIA-|tenant_id|token|audit|receipt|proofToken/,
  );
  const csv = renderCsv(
    publicDocument({ ...publicReport, period: publicReport.period }),
  );
  assert.doesNotMatch(csv, /RAHASIA-|audit|tenant_id/);
  for (const read of [
    () => db("public").$queryRaw`SELECT id FROM ledger_entries LIMIT 1`,
    () => db("public").$queryRaw`SELECT * FROM public_entries LIMIT 1`,
    () =>
      db("public")
        .$queryRaw`SELECT * FROM cash_report_totals(NULL,NULL,NULL,NULL)`,
    () => db("control").$queryRaw`SELECT id FROM ledger_entries LIMIT 1`,
  ])
    await assert.rejects(read(), /permission denied/);

  const second = (await login(a.email, a.password, label())).token;
  const stale = (await portalSettings(second))!.visibilityVersion;
  const restricted = { ...all, show_balance: false, show_reports: false, allow_proofs: false };
  await changePortal(a.token, {
    action: "VISIBILITY", profileId: profile.id, expectedVisibility: stale, visibility: restricted,
  }, uid());
  const stripped = await publicPortal(slug, label());
  assert.equal(stripped.data?.balance, undefined);
  assert.equal(stripped.proof, undefined);
  await assert.rejects(publicPortal(slug, label(), {}), { status: 404 });
  await assert.rejects(changePortal(second, {
    action: "VISIBILITY", profileId: profile.id, expectedVisibility: stale,
    visibility: { ...all, show_movements: false },
  }, uid()), { status: 409 });
  assert.equal((await publicPortal(slug, label())).data?.balance, undefined);
  await changePortal(second, {
    action: "VISIBILITY", profileId: profile.id,
    expectedVisibility: (await portalSettings(second))!.visibilityVersion,
    visibility: { ...restricted, show_movements: false },
  }, uid());
  assert.equal((await publicPortal(slug, label())).data?.balance, undefined);

  const pool = operator();
  try {
    await pool.query(
      "UPDATE subscriptions SET starts_at=clock_timestamp()-interval '2 days', ends_at=clock_timestamp()-interval '1 day' WHERE tenant_id=$1",
      [a.tenant],
    );
  } finally {
    await pool.end();
  }
  await assert.rejects(publicPortal(slug, label()), { status: 404 });
  assert.equal((await privateReport(a.token, {})).totals.closing, "250");
});
