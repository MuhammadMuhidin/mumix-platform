import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { paymentFixture } from "../payment-fixture";
import { label, uid, operator } from "../fixtures";
import { changePortal } from "../../src/modules/tenant/service";
import {
  submitProof,
  readProof,
  verifyInvitation,
} from "../../src/modules/finance/proofs";
import { listFinance, cashSummary } from "../../src/modules/finance/queries";
import { db } from "../../src/shared/db";
import { digest, opaque } from "../../src/modules/auth/secrets";
import { config } from "../../src/shared/config";
import { fileDigest, receiptLimit } from "../../src/modules/finance/images";
import { scan } from "../../src/modules/finance/scan";
import { customerTask } from "../../src/modules/auth/guards";
import { auditContext } from "../../src/modules/finance/transaction";

test("kode satu tagihan, karantina dan verifikasi transfer oleh pemilik", async () => {
  const { a, f, ids, pay, second, send, snapshot } = await paymentFixture(),
    b = await f.customer();
  const slug = "uji-" + label();
  await assert.rejects(send({ action: "ISSUE_TOKEN", id: ids[0] }), {
    status: 409,
  });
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
  const issue = { action: "ISSUE_TOKEN", id: ids[0], key: uid() };
  const invitation = await send(issue);
  assert.deepEqual(await send(issue), invitation);
  const secret = invitation.proofToken!;
  const bytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  const submit = (key = secret, body = bytes, mime = "image/png") =>
    submitProof(slug, key, mime, body, uid());
  await assert.rejects(verifyInvitation(slug, opaque()), { status: 404 });
  await assert.rejects(verifyInvitation("lain-" + slug, secret), {
    status: 404,
  });
  await assert.rejects(submit(secret, bytes, "image/jpeg"), { status: 415 });
  await assert.rejects(submit(secret, Buffer.alloc(receiptLimit + 1)), {
    status: 415,
  });
  await assert.rejects(
    submit(secret, Buffer.concat([bytes, Buffer.from("<svg/>")])),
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
    SELECT id FROM submit_proof(${slug},${digest(secret)},${fileDigest(bytes)},'image/png',${bytes.length}::int,false,${uid()}::uuid)`;
  await assert.rejects(readProof(a.token, stage.id), { status: 404 });
  await assert.rejects(
    send({ action: "APPROVE_PROOF", id: stage.id, date: pay.date }),
    { status: 404 },
  );
  assert.deepEqual(await submit(), { submitted: true });
  assert.deepEqual(await submit(), { submitted: true });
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
  const scannerHost = c.CLAMD_HOST;
  try {
    c.CLAMD_HOST = undefined;
    await assert.rejects(readProof(a.token, pending.id), { status: 503 });
    await assert.rejects(submit(), { status: 503 });
  } finally {
    c.CLAMD_HOST = scannerHost;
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
  await assert.rejects(verifyInvitation(slug, secret), { status: 404 });

  // A pending proof stays pending when cash settles its invoice manually.
  const next = await send({ ...issue, key: uid() });
  await submit(next.proofToken);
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

  const revoked = await send({ ...issue, id: ids[1], key: uid() });
  await send({ action: "REVOKE_TOKEN", id: ids[1] });
  await assert.rejects(submit(revoked.proofToken), { status: 404 });
  const expired = opaque();
  await customerTask(a.token, true, async (tx, ctx) => {
    await auditContext(tx, ctx, uid());
    await tx.proof_tokens.create({
      data: {
        tenant_id: ctx.tenantId,
        invoice_id: ids[1],
        token_hash: digest(expired),
        expires_at: new Date(0),
      },
    });
  });
  await assert.rejects(submit(expired), { status: 404 });
  const archived = await send({ ...issue, id: ids[2], key: uid() });
  await changePortal(
    a.token,
    { action: "ARCHIVE", profileId: profile.id },
    uid(),
  );
  await assert.rejects(submit(archived.proofToken), { status: 404 });
});
