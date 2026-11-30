import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {qrMatrix,qrSvg} from "../../src/modules/table/qr.ts";
test("matches independent byte-mode reference matrix (version 10-L mask 0)",()=>{
 const value="https://order.mumix.biz.id/kopi-senja/t/"+"a".repeat(64);
 const matrix=qrMatrix(value);
 assert.equal(matrix.length,57);
 assert.equal(createHash("sha256").update(matrix.flat().map(x=>x?"1":"0").join("")).digest("hex"),"45f6963f58a48cee96695f710a096c890b4be265084d0a55f9d0ea8cc354bebd");
 assert.ok(qrSvg(value).includes('viewBox="0 0 65 65"'));
});
test("rejects invalid length and non-ASCII payload",()=>{
 assert.throws(()=>qrMatrix("x".repeat(272)));
 assert.throws(()=>qrMatrix("é"));
 assert.equal(qrMatrix("x".repeat(271)).length,57);
});
test("odd payload length uses canonical padding",()=>{
 const value="https://order.mumix.biz.id/kopi-senja/t/"+"a".repeat(63);
 assert.equal(createHash("sha256").update(qrMatrix(value).flat().map(x=>x?"1":"0").join("")).digest("hex"),"2c1e71a777aa503808e562bf656724d0965167ecfc1fa5a6432dda7dc060cd49");
});
