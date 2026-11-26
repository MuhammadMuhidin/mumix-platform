import test from "node:test";
import assert from "node:assert/strict";
import { foundation } from "../fixtures";
import { MinioQuarantine } from "../../src/shared/storage";
import { config } from "../../src/shared/config";
test("MinIO menyimpan objek karantina scoped dan menolak baca anonim", async () => {
  const f = await foundation(),
    a = await f.customer();
  const key = await new MinioQuarantine().stage(
    a.token,
    Buffer.from("sintetis"),
  );
  await assert.rejects(
    new MinioQuarantine().stage(f.admin, Buffer.from("sintetis")),
    { status: 403 },
  );
  assert(key.startsWith(a.tenant + "/quarantine/"));
  const c = config(),
    res = await fetch(c.STORAGE_ENDPOINT + "/" + c.STORAGE_BUCKET + "/" + key);
  assert.equal(res.status, 403);
});
