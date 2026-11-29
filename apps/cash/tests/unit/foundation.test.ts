import test from "node:test";
import assert from "node:assert/strict";
import { canonicalSlug, portalInput } from "../../src/modules/tenant/service";
import { planInput } from "../../src/modules/subscription/service";
import {
  hashPassword,
  passwordMatches,
  opaque,
  digest,
  sameSecret,
  cookieOptions,
} from "../../src/modules/auth/secrets";
test("slug kanonis ASCII dan batas panjang", () => {
  for (const s of ["abc", "0-2", "a".repeat(50)])
    assert(canonicalSlug.safeParse(s).success);
  for (const s of [
    "ab",
    "a".repeat(51),
    "Kas",
    "kás",
    "-kas",
    "kas-",
    "ka--s",
    "ka%2fs",
    "a/b",
    "../x",
    "aa_b",
  ])
    assert(!canonicalSlug.safeParse(s).success);
});
test("DTO hanya menerima field yang dikenal dan rupiah eksak", () => {
  const plan = {
    name: "Sintetis",
    days: 1,
    price: "9007199254740993",
    available: true,
  };
  assert.equal(planInput.parse(plan).price, plan.price);
  for (const price of ["-1", "1.3", "001", "9".repeat(19)])
    assert(!planInput.safeParse({ ...plan, price }).success);
  for (const key of ["tenantId", "role", "balance"])
    assert(
      !portalInput.safeParse({
        action: "SAVE",
        name: "Kas",
        slug: "kas-uji",
        [key]: "abc",
      }).success,
    );
});
test("token opak dan cookie host-only", () => {
  const a = opaque();
  assert.equal(a.length, 64);
  assert.notEqual(a, opaque());
  assert.notEqual(a, digest(a));
  assert(sameSecret(a, a));
  assert(!sameSecret(a, ""));
  assert.deepEqual(cookieOptions, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
  });
});
test("password menggunakan Argon2id, salt acak dan verifikasi", async () => {
  const p = opaque(),
    a = await hashPassword(p);
  assert.match(a, /^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
  assert.notEqual(a, await hashPassword(p));
  assert(await passwordMatches(a, p));
  assert(!(await passwordMatches(a, opaque())));
  assert(!(await passwordMatches(null, p)));
});

test("deskripsi paket opsional, maksimal 200 karakter dan di-trim", () => {
  const plan = { name: "Paket", days: 30, price: "25000", available: true };
  assert.equal(planInput.parse(plan).description, undefined);
  assert.equal(planInput.parse({ ...plan, description: "  Untuk komunitas  " }).description, "Untuk komunitas");
  assert.equal(planInput.parse({ ...plan, description: "" }).description, "");
  assert.equal(planInput.safeParse({ ...plan, description: "a".repeat(201) }).success, false);
});
