import test from "node:test";
import assert from "node:assert/strict";
import { uid, foundation } from "../fixtures";
import { storageClient } from "../../src/shared/storage";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { attachReceipt } from "../../src/modules/finance/receipts";
import { changeFinance } from "../../src/modules/finance/service";
import sharp from "sharp";
import { storeImage } from "../../src/modules/finance/images";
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
