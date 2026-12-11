import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { paymentFixture, enableProofs } from "../payment-fixture";
import { label, uid, operator, control } from "../fixtures";
import { changePortal } from "../../src/modules/tenant/service";
import {
  submitSelfProof,
  readProof,
  proofOptions,
} from "../../src/modules/finance/proofs";
import { listFinance, cashSummary } from "../../src/modules/finance/queries";
import { db } from "../../src/shared/db";
import { config } from "../../src/shared/config";
import { fileDigest, receiptLimit } from "../../src/modules/finance/images";
import { scan } from "../../src/modules/finance/scan";

async function proofNotifications(tenant:string){
  const pool=control();
  try {
    const result=await pool.query("SELECT count(*)::int AS n FROM notification_outbox WHERE kind='cash.proof-ready' AND scope_id=$1",[tenant]);
    return result.rows[0].n;
  }finally{await pool.end();}
}

test("bukti mandiri, karantina dan verifikasi transfer oleh pemilik", async () => {
  const { a, f, ids, pay, second, send, snapshot } = await paymentFixture(),
    b = await f.customer();
  const slug = "uji-" + label();
  const code = (await listFinance(a.token, { view: "members" })).rows[0].code!;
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
  assert.deepEqual(await proofOptions(slug, { code, month: "" }), []);
  await enableProofs(a.token, profile.id);
  await assert.rejects(send({ action: "ISSUE_TOKEN", id: ids[0] }));
  await assert.rejects(db("public").$queryRaw`SELECT has_proof_invitation(${slug},${"0".repeat(64)})`);
  await assert.rejects(db("public").$queryRaw`SELECT * FROM submit_proof(${slug},${"0".repeat(64)},${"0".repeat(64)},'image/png',1,false,${uid()}::uuid)`);
  const bytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  const selection = { code, month: "", invoiceIds: [ids[0]] };
  const submit = (memberCode = code, body = bytes, mime = "image/png", invoiceIds = [ids[0]]) =>
    submitSelfProof(slug, { code: memberCode, month: "", invoiceIds }, mime, body, uid());
  await assert.rejects(submit("invalid-member"), { status: 404 });
  await assert.rejects(submitSelfProof("lain-" + slug, selection, "image/png", bytes, uid()), { status: 404 });
  await assert.rejects(submit(code, bytes, "image/jpeg"), { status: 415 });
  await assert.rejects(submit(code, Buffer.alloc(receiptLimit + 1)), {
    status: 415,
  });
  await assert.rejects(
    submit(code, Buffer.concat([bytes, Buffer.from("<svg/>")])),
    { status: 415 },
  );
  await assert.rejects(
    scan(
      Buffer.from(
        "X5O!P%@AP[4" +
          String.fromCharCode(92) +
          "PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
      ),
    ),
    { status: 422 },
  );
  // Model an interrupted process between metadata reservation and private object write.
  const [stage] = await db("public").$queryRaw<{ id: string }[]>`
    SELECT id FROM submit_self_proof(${slug},${code},NULL::date,ARRAY[${ids[0]}::uuid],${fileDigest(bytes)},'image/png',${bytes.length}::int,false,${uid()}::uuid)`;
  assert.equal(await proofNotifications(a.tenant),0);
  await assert.rejects(readProof(a.token, stage.id), { status: 404 });
  await assert.rejects(
    send({ action: "APPROVE_PROOF", id: stage.id, date: pay.date }),
    { status: 404 },
  );
  assert.deepEqual(await submit(), { submitted: true });
  assert.deepEqual(await submit(), { submitted: true });
  assert.equal(await proofNotifications(a.tenant),1);
  const [pending] = (await listFinance(a.token, { view: "proofs" })).rows;
  assert.equal(pending.status, "PENDING");
  assert.equal((await snapshot()).payments, 0);
  const c = config();
  assert.equal(
    (
      await fetch(
        c.STORAGE_ENDPOINT +
          "/" +
          c.STORAGE_BUCKET +
          "/" +
          a.tenant +
          "/proofs/" +
          pending.id,
      )
    ).status,
    403,
  );
  assert.equal(
    (await sharp(await readProof(a.token, pending.id)).metadata()).format,
    "jpeg",
  );
  const scannerHost = c.CLAMAV_HOST;
  try {
    c.CLAMAV_HOST = undefined;
    await assert.rejects(readProof(a.token, pending.id), { status: 503 });
    await assert.rejects(submit(), { status: 503 });
  } finally {
    c.CLAMAV_HOST = scannerHost;
  }
  await assert.rejects(readProof(b.token, pending.id), { status: 404 });
  await assert.rejects(readProof(f.admin, pending.id), { status: 403 });
  const approve = {
    action: "APPROVE_PROOF",
    id: pending.id,
    date: pay.date,
    key: uid(),
  };
  await assert.rejects(send(approve, b.token), { status: 404 });
  await assert.rejects(send(approve, f.admin), { status: 403 });
  const auditRequest = uid();
  const constraint = "review_test_" + auditRequest.replaceAll("-", "");
  const pool = operator();
  const beforeApproval = await snapshot();
  try {
    await pool.query(`ALTER TABLE tenant_audit_events ADD CONSTRAINT ${constraint}
      CHECK (action<>'PROOF_APPROVED' OR request_id<>'${auditRequest}'::uuid) NOT VALID`);
    await assert.rejects(send(approve, a.token, auditRequest));
    assert.deepEqual(await snapshot(), beforeApproval);
    assert.equal(
      (await listFinance(a.token, { view: "proofs" })).rows[0].status,
      "PENDING",
    );
  } finally {
    await pool.query(
      `ALTER TABLE tenant_audit_events DROP CONSTRAINT IF EXISTS ${constraint}`,
    );
    await pool.end();
  }
  const outcomes = await Promise.allSettled([
    send(approve),
    send({ ...approve, key: uid() }, second),
  ]);
  assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
  assert.equal((await snapshot()).ledger, 1);
  assert.equal((await cashSummary(a.token)).balance, "300");
  const [p] = (await listFinance(a.token, { view: "payments" })).rows;
  assert.equal(p.status, "TRANSFER");
  await send({
    action: "REVERSE_PAYMENT",
    id: p.id,
    date: pay.date,
    note: "Pengembalian",
  });
  assert.equal(
    (await listFinance(a.token, { view: "proofs" })).rows[0].status,
    "APPROVED",
  );
  assert.ok((await proofOptions(slug, { code, month: "" })).some(row => row.id === ids[0]));

  // A pending proof stays pending when cash settles its invoice manually.
  await submit();
  const [other] = (
    await listFinance(a.token, { view: "proofs", filter: "PENDING" })
  ).rows;
  await send({ ...pay, invoiceIds: [ids[0]] });
  await assert.rejects(send({ ...approve, id: other.id, key: uid() }), {
    status: 409,
  });
  const beforeReject = await snapshot();
  const reject = {
    action: "REJECT_PROOF",
    key: uid(),
    id: other.id,
    note: "Sudah dibayar tunai",
  };
  assert.deepEqual(await send(reject), await send(reject));
  assert.equal((await snapshot()).ledger, beforeReject.ledger);
  const [rejected] = (
    await listFinance(a.token, { view: "proofs", filter: "REJECTED" })
  ).rows;
  assert.equal(rejected.reason, reject.note);
  await assert.rejects(send({ ...approve, id: other.id, key: uid() }), {
    status: 409,
  });

  await enableProofs(a.token, profile.id, false);
  await assert.rejects(submit(code, bytes, "image/png", [ids[1]]), { status: 404 });
  await enableProofs(a.token, profile.id);
  await changePortal(
    a.token,
    { action: "ARCHIVE", profileId: profile.id },
    uid(),
  );
  await assert.rejects(submit(code, bytes, "image/png", [ids[2]]), { status: 404 });
});
