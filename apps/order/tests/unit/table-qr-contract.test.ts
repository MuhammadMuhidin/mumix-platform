import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { qrMatrix, qrSvg } from "../../src/modules/table/qr.ts";

// Stable test-vector input; production QR origins are configured separately.
const prefix = "https://order.mumix.biz.id/kopi-senja/t/";
const fingerprint = (value: string) => {
  const matrix = qrMatrix(value);
  assert.equal(matrix.length, 57);
  assert.ok(matrix.every(row => row.length === 57));
  return createHash("sha256").update(matrix.flat().map(dark => dark ? "1" : "0").join("")).digest("hex");
};
test("table QR matches independent version 10-L byte-mode reference vectors", () => {
  // Preserve independent known-answer vectors, not snapshots regenerated from this implementation.
  assert.equal(fingerprint(prefix + "a".repeat(64)), "45f6963f58a48cee96695f710a096c890b4be265084d0a55f9d0ea8cc354bebd");
  assert.equal(fingerprint(prefix + "a".repeat(63)), "2c1e71a777aa503808e562bf656724d0965167ecfc1fa5a6432dda7dc060cd49");
  assert.notEqual(fingerprint(prefix + "a".repeat(64)), fingerprint(prefix + "b".repeat(64)));
  assert.match(qrSvg(prefix + "a".repeat(64)), /viewBox="0 0 65 65"/);
});
test("QR rejects non-ASCII or excessive payloads and accepts the maximum size", () => {
  assert.throws(() => qrMatrix("x".repeat(272)), RangeError);
  assert.throws(() => qrMatrix("é"), RangeError);
  assert.equal(qrMatrix("x".repeat(271)).length, 57);
});
