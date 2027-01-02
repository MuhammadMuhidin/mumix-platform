import assert from "node:assert/strict";
import test from "node:test";
import { control, label, uid } from "../fixtures";
import { configureSignupTestSmtp } from "../synthetic";
import { notificationWorker } from "../../src/modules/auth/customer-recovery";
import { signup } from "../../src/modules/auth/signup";

test("permintaan dan penggunaan OTP bersamaan hanya membuat satu akun", async (t) => {
  t.after(configureSignupTestSmtp());
  const pool = control();
  const email = `${label()}@example.test`;
  let message = "";
  try {
    await pool.query("UPDATE signup_settings SET enabled=true WHERE singleton=true");
    const requests = await Promise.all(Array.from({ length: 4 }, () => signup.request(email, "192.0.2.21")));
    assert.equal(requests.filter(status => status === "sent").length, 1);
    assert.equal(requests.filter(status => status === "rate_limited").length, 3);
    await pool.query("SELECT enqueue_system_notification('account.password-updated','account',$1::uuid,$2)", [uid(), uid()]);
    assert.equal(await signup.deliverNext({ async send() { throw Error("Unexpected signup delivery"); } }), false);
    const unexpected: string[] = [];
    assert.equal(await notificationWorker.deliverNext({ async send(mail) {
      unexpected.push(mail.to);
      return { status: "accepted" };
    } }), true);
    assert.deepEqual(unexpected, []);
    assert.equal(await signup.deliverNext({ async send(mail) { message = mail.text; } }), true);
    const code = message.match(/\b\d{6}\b/)?.[0];
    assert.ok(code);
    const verifications = await Promise.all(Array.from({ length: 4 }, () =>
      signup.verify({ email, code }, "192.0.2.21"),
    ));
    assert.equal(verifications.filter(result => result.status === "verified").length, 1);
    assert.equal(verifications.filter(result => result.status === "invalid_code").length, 3);
    const proof = verifications.find(result => result.status === "verified")?.proof;
    assert.ok(proof);
    const attempts = await Promise.all(Array.from({ length: 4 }, () =>
      signup.complete({ email, proof, password: "synthetic signup password 123" }, "192.0.2.21"),
    ));
    assert.equal(attempts.filter(result => result.status === "created").length, 1);
    assert.equal(attempts.filter(result => result.status === "invalid_code").length, 3);
    const { rows: [row] } = await pool.query<{ accounts: number; trials: number }>(`
      SELECT (SELECT count(*)::int FROM accounts WHERE email=$1) AS accounts,
        (SELECT count(*)::int FROM signup_trials t JOIN tenants x ON x.id=t.tenant_id
          JOIN accounts a ON a.id=x.owner_id WHERE a.email=$1) AS trials`, [email]);
    assert.deepEqual(row, { accounts: 1, trials: 1 });
    const notifications: string[] = [];
    assert.equal(await notificationWorker.deliverNext({ async send(mail) {
      notifications.push(mail.to);
      return { status: "accepted" };
    } }), true);
    assert.deepEqual(notifications, [email]);
  } finally {
    await pool.query("UPDATE signup_settings SET enabled=false WHERE singleton=true");
    await pool.end();
  }
});
