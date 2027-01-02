import assert from "node:assert/strict";
import test from "node:test";
import { foundation, control, label, uid } from "../fixtures";
import { signup } from "../../src/modules/auth/signup";
import { dashboard, changePortal } from "../../src/modules/tenant/service";
import { changeSubscription, savePlan } from "../../src/modules/subscription/service";
import { adminCustomers, adminPlans, subscriptionChoices } from "../../src/modules/customer-admin/read-model";
import { changeSignupSetting, signupAvailable, signupSetting } from "../../src/modules/customer-admin/signup-settings";
import { TRIAL_PLAN_ID } from "../../src/modules/subscription/trial";
import { configureSignupTestSmtp } from "../synthetic";

test("pendaftaran OTP membuat trial, kedaluwarsa membatasi penulisan, dan admin memperpanjang", async (t) => {
  t.after(configureSignupTestSmtp());
  const pool = control();
  const email = `${label()}@example.test`;
  const password = "synthetic signup password 123";
  let message = "";
  const { rows: [original] } = await pool.query<{ enabled: boolean }>("SELECT enabled FROM signup_settings WHERE singleton=true");
  try {
    await pool.query("UPDATE signup_settings SET enabled=false WHERE singleton=true");
    assert.equal(await signupAvailable(), false);
    assert.equal(await signup.request(email, "192.0.2.10"), "unavailable");
    await pool.query("UPDATE signup_settings SET enabled=true WHERE singleton=true");
    assert.equal(await signupAvailable(), true);
    assert.equal(await signup.request(email, "192.0.2.10"), "sent");
    assert.equal(await signup.deliverNext({ async send(mail) { message = mail.text; } }), true);
    const code = message.match(/\b\d{6}\b/)?.[0];
    assert.ok(code, "email contains a code");
    const verification = await signup.verify({ email, code }, "192.0.2.10");
    assert.equal(verification.status, "verified");
    assert.ok(verification.proof);
    assert.equal((await signup.verify({ email, code }, "192.0.2.10")).status, "invalid_code");
    const wrongProof = verification.proof === "0".repeat(64) ? "1".repeat(64) : "0".repeat(64);
    assert.equal((await signup.complete({ email, proof: wrongProof, password }, "192.0.2.10")).status, "invalid_code");
    const input = { email, proof: verification.proof, password };
    const results = await Promise.all([
      signup.complete(input, "192.0.2.10"),
      signup.complete(input, "192.0.2.10"),
    ]);
    assert.deepEqual(results.map(item => item.status).sort(), ["created", "invalid_code"]);
    const result = results.find(item => item.status === "created")!;
    assert.equal(result.status, "created");
    assert.ok(result.session);
    assert.equal((await dashboard(result.session)).entitlement, "ACTIVE");
    await assert.rejects(signupSetting(result.session), { status: 403 });
    await assert.rejects(changeSignupSetting(result.session, false, uid()), { status: 403 });
    assert.equal((await signup.complete(input, "192.0.2.10")).status, "invalid_code");
    const { rows: [customer] } = await pool.query<{ id: string; tenant: string }>(
      "SELECT a.id,t.id AS tenant FROM accounts a JOIN tenants t ON t.owner_id=a.id WHERE a.email=$1", [email],
    );
    assert.ok(customer);
    const { rows: [trial] } = await pool.query<{ price: string; plan_name: string; ends_at: Date }>(
      "SELECT price,plan_name,ends_at FROM subscriptions WHERE tenant_id=$1", [customer.tenant],
    );
    assert.equal(trial.price, "0");
    assert.equal(trial.plan_name, "Uji coba");
    const { rows: [trialPeriod] } = await pool.query<{ same: boolean }>(
      `SELECT t.started_at=s.starts_at AND t.ends_at=s.ends_at AS same
       FROM signup_trials t JOIN subscriptions s ON s.tenant_id=t.tenant_id WHERE t.tenant_id=$1`, [customer.tenant],
    );
    assert.equal(trialPeriod.same, true);
    await pool.query(`UPDATE subscriptions SET starts_at=clock_timestamp()-interval '31 days',
      ends_at=clock_timestamp()-interval '1 second' WHERE tenant_id=$1`, [customer.tenant]);
    assert.equal((await dashboard(result.session)).entitlement, "EXPIRED");
    await assert.rejects(changePortal(result.session, { action: "SAVE", name: "Uji", slug: "uji-" + label() }, uid()), { status: 403 });
    const { rows: [expired] } = await pool.query<{ ends_at: Date }>("SELECT ends_at FROM subscriptions WHERE tenant_id=$1", [customer.tenant]);
    const admin = await foundation();
    assert.ok((await adminPlans(admin.admin, 1)).rows.every(plan => plan.name !== "Uji coba pendaftaran internal"));
    assert.ok((await subscriptionChoices(admin.admin)).every(plan => plan.id !== TRIAL_PLAN_ID));
    await assert.rejects(changeSubscription(admin.admin, {
      action: "RENEW", customerId: customer.id, planId: TRIAL_PLAN_ID.toUpperCase(), expectedEnd: expired.ends_at.toISOString(),
    }, uid()), { status: 404 });
    const trialCustomer = await adminCustomers(admin.admin, { page: 1, query: email });
    assert.equal(trialCustomer.rows[0].isTrial, true);
    await changeSubscription(admin.admin, {
      action: "RENEW", customerId: customer.id, planId: admin.plan, expectedEnd: expired.ends_at.toISOString(),
    }, uid());
    assert.equal((await dashboard(result.session)).entitlement, "ACTIVE");
    const renewedCustomer = await adminCustomers(admin.admin, { page: 1, query: email });
    assert.equal(renewedCustomer.rows[0].isTrial, false);
  } finally {
    await pool.query("UPDATE signup_settings SET enabled=$1 WHERE singleton=true", [original.enabled]);
    await pool.end();
  }
});

test("paket trial tidak dapat diubah dan pelanggan admin tidak mendapat trial", async () => {
  const admin = await foundation();
  await assert.rejects(savePlan(admin.admin, {
    id: TRIAL_PLAN_ID.toUpperCase(), name: "Uji", days: 30, price: "0", available: true,
  }, uid()), { status: 409 });
  const manualCustomer = await admin.customer(false);
  const manual = await adminCustomers(admin.admin, { page: 1, query: manualCustomer.email });
  assert.equal(manual.rows[0].isTrial, false);
  assert.equal(manual.rows[0].entitlement, "PENDING");
});
