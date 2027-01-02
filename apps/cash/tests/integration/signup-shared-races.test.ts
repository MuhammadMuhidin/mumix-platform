import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import type { PoolClient } from "pg";
import { configureSignupTestSmtp, control, label } from "../synthetic";
import { createSignup } from "../../src/shared/password-email/signup.mjs";

test("OTP dan bukti tahan permintaan bersamaan, penonaktifan, dan kode baru", async (t) => {
  t.after(configureSignupTestSmtp());
  const pool = control();
  let pause: (() => Promise<void>) | undefined;
  const signup = createSignup<PoolClient, string>({
    product: "cash",
    origin: () => "https://cash.example.test",
    env: process.env,
    requireName: false,
    createTransport: () => { throw new Error("SMTP must be mocked"); },
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async query(client, sql, values) { return (await client.query(sql, values)).rows; },
    async emailTaken(client, email) {
      return Boolean((await client.query("SELECT 1 FROM accounts WHERE email=$1", [email])).rowCount);
    },
    async hashPassword() {
      if (pause) await pause();
      return "$argon2id$synthetic";
    },
    async createTrial(client, { email }) {
      const account = randomUUID(), tenantId = randomUUID();
      await client.query("INSERT INTO accounts(id,email,password_hash,role) VALUES($1,$2,$3,'CUSTOMER')", [account, email, "$argon2id$synthetic"]);
      await client.query("INSERT INTO tenants(id,owner_id) VALUES($1,$2)", [tenantId, account]);
      return { tenantId, session: "synthetic-session", startedAt: new Date("2027-01-01T00:00:00Z"), endsAt: new Date("2027-01-31T00:00:00Z") };
    },
  });
  let message = "";
  const mailer = { async send(mail: { text: string }) { message = mail.text; } };
  async function getCode(email: string) {
    assert.equal(await signup.request(email, "192.0.2.31"), "sent");
    message = "";
    assert.equal(await signup.deliverNext(mailer), true);
    const code = message.match(/\b\d{6}\b/)?.[0];
    assert.ok(code);
    return code;
  }
  function blockHash() {
    let started!: () => void;
    let release!: () => void;
    const entered = new Promise<void>(resolve => { started = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    pause = async () => { started(); await gate; };
    return { entered, release };
  }
  const password = "synthetic signup password 123";
  let replacementEmail: string | undefined;
  try {
    await pool.query("UPDATE signup_settings SET enabled=true WHERE singleton=true");
    const first = `${label()}@example.test`;
    const requests = await Promise.all(Array.from({ length: 4 }, () => signup.request(first, "192.0.2.31")));
    assert.equal(requests.filter(status => status === "sent").length, 1);
    assert.equal(requests.filter(status => status === "rate_limited").length, 3);
    assert.equal(await signup.deliverNext(mailer), true);
    const code = message.match(/\b\d{6}\b/)?.[0];
    assert.ok(code);
    const checks = await Promise.all(Array.from({ length: 4 }, () => signup.verify({ email: first, code }, "192.0.2.31")));
    assert.equal(checks.filter(result => result.status === "verified").length, 1);
    assert.equal(checks.filter(result => result.status === "invalid_code").length, 3);
    const proof = checks.find(result => result.status === "verified")?.proof;
    assert.ok(proof);
    const completions = await Promise.all(Array.from({ length: 4 }, () => signup.complete({ email: first, proof, password }, "192.0.2.31")));
    assert.equal(completions.filter(result => result.status === "created").length, 1);
    assert.equal(completions.filter(result => result.status === "invalid_code").length, 3);

    const second = `${label()}@example.test`;
    const secondCode = await getCode(second);
    const secondProof = (await signup.verify({ email: second, code: secondCode }, "192.0.2.31")).proof;
    assert.ok(secondProof);
    const disabled = blockHash();
    const pending = signup.complete({ email: second, proof: secondProof, password }, "192.0.2.31");
    await disabled.entered;
    await pool.query("UPDATE signup_settings SET enabled=false WHERE singleton=true");
    disabled.release();
    assert.equal((await pending).status, "unavailable");
    pause = undefined;

    await pool.query("UPDATE signup_settings SET enabled=true WHERE singleton=true");
    const former = `${label()}@example.test`;
    const account = randomUUID(), tenant = randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO accounts(id,email,password_hash,role) VALUES($1,$2,$3,'CUSTOMER')", [account, former, "$argon2id$synthetic"]);
      await client.query("INSERT INTO tenants(id,owner_id) VALUES($1,$2)", [tenant, account]);
      await client.query("UPDATE accounts SET email=$2 WHERE id=$1", [account, `${label()}@example.test`]);
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    assert.equal(await signup.request(former, "192.0.2.31"), "sent");
    message = "";
    assert.equal(await signup.deliverNext(mailer), true);
    assert.match(message, /sudah pernah digunakan/);
    assert.doesNotMatch(message, /\b\d{6}\b/);

    const third = replacementEmail = `${label()}@example.test`;
    const thirdCode = await getCode(third);
    const thirdProof = (await signup.verify({ email: third, code: thirdCode }, "192.0.2.31")).proof;
    assert.ok(thirdProof);
    const replaced = blockHash();
    const stale = signup.complete({ email: third, proof: thirdProof, password }, "192.0.2.31");
    await replaced.entered;
    const key = createHmac("sha256", Buffer.from(process.env.SMTP_OUTBOX_KEY!, "hex"))
      .update(["signup", "limit", "cooldown\0" + third].join("\0")).digest("hex");
    await pool.query("UPDATE signup_limits SET expires_at=clock_timestamp()-interval '1 second' WHERE key=$1", [key]);
    assert.equal(await signup.request(third, "192.0.2.31"), "sent");
    replaced.release();
    assert.equal((await stale).status, "invalid_code");
    pause = undefined;
    const { rows: [absent] } = await pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM accounts WHERE email=ANY($1::text[])", [[second, third]],
    );
    assert.equal(absent.count, 0);
  } finally {
    if (replacementEmail) {
      const emailHash = createHmac("sha256", Buffer.from(process.env.SMTP_OUTBOX_KEY!, "hex"))
        .update(["signup", "email", replacementEmail].join("\0")).digest("hex");
      await pool.query(`UPDATE signup_outbox SET status='expired',payload=NULL,claim_id=NULL,lease_until=NULL,updated_at=clock_timestamp()
        WHERE email_hash=$1 AND status IN ('queued','processing')`, [emailHash]);
    }
    await pool.query("UPDATE signup_settings SET enabled=false WHERE singleton=true");
    await pool.end();
  }
});
