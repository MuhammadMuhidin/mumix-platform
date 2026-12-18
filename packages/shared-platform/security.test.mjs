import test from "node:test";
import assert from "node:assert/strict";
import { createPasswordVerifier, digest, opaqueToken, sameSecret, SESSION_SECONDS, PASSWORD_MIN, PASSWORD_MAX, ARGON2_COST, SESSION_COOKIE_OPTIONS } from "./security.mjs";

test("existing token encodings preserve 256 bits of entropy", () => {
  for (const encoding of ["hex", "base64url"]) {
    const tokens = Array.from({ length: 128 }, () => opaqueToken(encoding));
    assert.equal(new Set(tokens).size, tokens.length);
    for (const token of tokens) {
      assert.equal(Buffer.from(token, encoding).length, 32);
      assert.match(token, encoding === "hex" ? /^[0-9a-f]{64}$/ : /^[A-Za-z0-9_-]{43}$/);
    }
  }
  assert.throws(() => opaqueToken("utf8"), TypeError);
});

test("digest and fixed-format comparison preserve existing semantics", () => {
  assert.equal(digest("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(sameSecret("a".repeat(64), "a".repeat(64)), true);
  assert.equal(sameSecret("a".repeat(64), "b".repeat(64)), false);
  assert.equal(sameSecret("short", "short"), false);
  assert.equal(sameSecret(null, null), false);
});

test("unknown accounts verify a dummy but can never authenticate", async () => {
  let hashes = 0, verified = [];
  const matches = createPasswordVerifier(async () => { hashes++; return "dummy"; },
    async (hash, password) => { verified.push(hash); return password === "correct"; });
  assert.deepEqual(await Promise.all([matches(null, "correct"), matches(null, "wrong")]), [false, false]);
  assert.equal(hashes, 1);
  assert.deepEqual(verified, ["dummy", "dummy"]);
  assert.equal(await matches("stored", "correct"), true);
  assert.equal(await matches("stored", "wrong"), false);
});

test("failed dummy creation retries without swallowing verification errors", async () => {
  let attempts = 0;
  const matches = createPasswordVerifier(async () => {
    if (++attempts === 1) throw Error("hash failure");
    return "dummy";
  }, async (hash) => {
    if (hash === "invalid") throw Error("verify failure");
    return true;
  });
  await assert.rejects(matches(null, "password"), /hash failure/);
  assert.equal(await matches(null, "password"), false);
  assert.equal(attempts, 2);
  await assert.rejects(matches("invalid", "password"), /verify failure/);
});

test("common session and password policy is explicit and immutable", () => {
  assert.equal(SESSION_SECONDS, 43200);
  assert.equal(PASSWORD_MIN, 15);
  assert.equal(PASSWORD_MAX, 128);
  assert.deepEqual(ARGON2_COST, { memoryCost: 65536, timeCost: 3, parallelism: 1 });
  assert.deepEqual(SESSION_COOKIE_OPTIONS, { httpOnly: true, secure: true, sameSite: "strict", path: "/" });
  assert.equal(Object.isFrozen(ARGON2_COST), true);
  assert.equal(Object.isFrozen(SESSION_COOKIE_OPTIONS), true);
});

test("runtime pools reject cross-wired, privileged and reused identities before connecting", async () => {
  const { createTenantDatabase } = await import("./tenant-db.mjs");
  const env = {
    CONTROL_DATABASE_URL: "postgresql://kos_control:one@fixture/test",
    TENANT_DATABASE_URL: "postgresql://kos_tenant:two@fixture/test",
  };
  for (const tenant of [
    "kos_migrator:two@fixture/test", "kos_control:two@fixture/test",
    "kos_tenant:%6fne@fixture/test", "kos_tenant:two@fixture/other",
    "kos_tenant:two@fixture/test?user=kos_control", "absen_tenant:two@fixture/test",
  ]) {
    const {db} = createTenantDatabase({product:"kos",env:{...env,TENANT_DATABASE_URL:"postgresql://"+tenant}});
    for (const role of ["control","tenant"]) assert.throws(() => db(role), /identity|isolated/);
  }
});
