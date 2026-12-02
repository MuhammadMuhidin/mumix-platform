import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import pg from "pg";
const url = new URL(process.env.MIGRATION_DATABASE_URL ?? "");
if (
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  process.env.TEST_FIXTURES !== "synthetic-local"
)
  throw Error("Gunakan database uji lokal kosong.");
const pool = new pg.Pool({ connectionString: url.href });
try {
  assert.equal(
    (await pool.query("SELECT count(*)::int AS n FROM accounts")).rows[0].n,
    0,
  );
  const email = randomUUID() + "@example.invalid";
  const run = (command, input) =>
    spawnSync(
      process.execPath,
      ["--import", "tsx", "scripts/admin.ts", command, email],
      { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    );
  assert.equal(run("bootstrap", randomBytes(32).toString("hex")).status, 0);
  assert.equal(run("bootstrap", randomBytes(32).toString("hex")).status, 1);
  const account = (await pool.query("SELECT id FROM accounts WHERE email=$1", [email])).rows[0];
  await pool.query("UPDATE accounts SET password_hash=NULL WHERE id=$1", [account.id]);
  await pool.query("INSERT INTO credentials(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 minutes')", [account.id, randomBytes(32).toString("hex")]);
  assert.equal(run("reset", "").status, 1);
  const reset = run("reset-password", randomBytes(32).toString("hex"));
  assert.equal(reset.status, 0);
  assert.equal(reset.stdout.trim(), "Password admin berhasil direset.");
  const state = (await pool.query("SELECT password_hash,must_change_password,temporary_password_expires_at FROM accounts WHERE id=$1", [account.id])).rows[0];
  assert.match(state.password_hash, /^\$argon2id\$/);
  assert.equal(state.must_change_password, false);
  assert.equal(state.temporary_password_expires_at, null);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM credentials WHERE user_id=$1", [account.id])).rows[0].n, 0);
  assert.equal(
    (await pool.query("SELECT count(*)::int AS n FROM platform_audit_events"))
      .rows[0].n,
    2,
  );
  console.log(
    "Bootstrap sekali, penolakan duplikat, reset operator dan audit lulus.",
  );
} finally {
  await pool.end();
}
