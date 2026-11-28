import test from "node:test";
import assert from "node:assert/strict";
import { uid, foundation, operator } from "../fixtures";
import { storageClient } from "../../src/shared/storage";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { attachReceipt, readReceipt } from "../../src/modules/finance/receipts";
import { changeFinance } from "../../src/modules/finance/service";
import sharp from "sharp";
import { storeImage, fileDigest } from "../../src/modules/finance/images";
import { config } from "../../src/shared/config";
test("MinIO menyimpan bukti per kas, menolak baca anonim dan membatasi prefix tulis", async () => {
  const f = await foundation(),
    a = await f.customer();
  const entry = await changeFinance(
    a.token,
    {
      action: "OPENING",
      key: uid(),
      date: "2020-01-01",
      amount: "1",
      note: "Uji storage",
    },
    uid(),
  );
  const bytes = await sharp({
    create: { width: 4, height: 4, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await assert.rejects(
    attachReceipt(f.admin, entry.id, uid(), "image/png", bytes),
    { status: 403 },
  );
  const receipt = await attachReceipt(
    a.token,
    entry.id,
    uid(),
    "image/png",
    bytes,
  );
  const key = a.tenant + "/receipts/" + receipt.id;
  const client = storageClient();
  try {
    await assert.rejects(
      client.send(
        new PutObjectCommand({
          Bucket: config().STORAGE_BUCKET,
          Key: a.tenant + "/quarantine/" + uid(),
          Body: bytes,
        }),
      ),
      { name: "AccessDenied" },
    );
  } finally {
    client.destroy();
  }
  const c = config(),
    res = await fetch(c.STORAGE_ENDPOINT + "/" + c.STORAGE_BUCKET + "/" + key);
  assert.equal(res.status, 403);
});

test("retry penyimpanan memverifikasi isi objek sebelum finalisasi", async () => {
  const key = uid() + "/proofs/" + uid();
  const original = Buffer.from("bukti-A");
  await storeImage(key, original);
  await storeImage(key, original);
  await assert.rejects(storeImage(key, Buffer.from("bukti-B")));
  await assert.rejects(storeImage(key, Buffer.from("ukuran berbeda")));
  await storeImage(key, original);
});

test("reservasi lampiran gagal dapat diganti eksplisit dengan ID baru, bukti final tetap immutable", async () => {
  const f = await foundation(), a = await f.customer();
  const entry = await changeFinance(a.token, { action: "OPENING", key: uid(), date: "2020-01-01", amount: "1", note: "Uji recovery" }, uid());
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } }).png().toBuffer();
  const old = uid(), pool = operator();
  try {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      await connection.query("SELECT set_config('cash.actor',$1,true),set_config('cash.request',$2,true)", [a.id, uid()]);
      await connection.query("INSERT INTO receipts(id,tenant_id,entry_id,digest,bytes,mime) VALUES($1,$2,$3,$4,$5,'image/png')", [old,a.tenant,entry.id,fileDigest(Buffer.from("lost")),4]);
      await connection.query("COMMIT");
    } finally { connection.release(); }
    await assert.rejects(attachReceipt(a.token, entry.id, uid(), "image/png", png), { status: 409 });
    const result = await attachReceipt(a.token, entry.id, uid(), "image/png", png, true);
    assert.notEqual(result.id, old);
    assert.ok((await readReceipt(a.token, result.id)).length);
    const different = await sharp({ create: { width: 4, height: 4, channels: 3, background: "blue" } }).png().toBuffer();
    await assert.rejects(attachReceipt(a.token, entry.id, uid(), "image/png", different, true), { status: 409 });
  } finally { await pool.end(); }
});
