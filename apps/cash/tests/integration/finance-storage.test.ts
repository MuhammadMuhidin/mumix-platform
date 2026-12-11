import test from "node:test";
import assert from "node:assert/strict";
import { foundation, uid } from "../fixtures";
import { changeFinance } from "../../src/modules/finance/service";
import { cashSummary } from "../../src/modules/finance/queries";
import { attachReceipt, readReceipt } from "../../src/modules/finance/receipts";
import sharp from "sharp";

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
