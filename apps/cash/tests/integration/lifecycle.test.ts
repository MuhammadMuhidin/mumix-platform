import test from "node:test";
import assert from "node:assert/strict";
import { foundation, uid, label, operator, control, syntheticAdmin, customerPasswordToken } from "../fixtures";
import { dashboard, changePortal } from "../../src/modules/tenant/service";
import {
  changeSubscription,
  savePlan,
} from "../../src/modules/subscription/service";
import { publicPortal, publicPlans } from "../../src/modules/transparency/service";
import { changeAccount, adminOverview, createCustomer, createCustomerInput } from "../../src/modules/customer-admin/service";
import { login, changeCustomerPassword, changeAdminPassword, sessionChange } from "../../src/modules/auth/service";
import { recovery } from '../../src/modules/auth/customer-recovery';
import { opaque, digest, hashPassword } from "../../src/modules/auth/secrets";
test("aktivasi, snapshot, expiry, perpanjangan, pencabutan, suspend dan pemulihan", async () => {
  const f = await foundation(),
    a = await f.customer(false),
    slug = "kas-" + label();
  const save = { action: "SAVE" as const, name: "Kas uji", slug };
  assert.equal((await dashboard(a.token)).entitlement, "PENDING");
  await assert.rejects(changePortal(a.token, save, uid()), { status: 403 });
  await changeSubscription(
    f.admin,
    { customerId: a.id, planId: f.plan, action: "ACTIVATE" },
    uid(),
  );
  const p = await changePortal(a.token, save, uid());
  await assert.rejects(publicPortal(slug, label()), { status: 404 });
  await changePortal(a.token, { action: "PUBLISH", profileId: p.id }, uid());
  assert.deepEqual(await publicPortal(slug, label()), {
    name: save.name,
    slug,
  });
  await savePlan(
    f.admin,
    {
      id: f.plan,
      name: "Versi " + label(),
      days: 9,
      price: "250",
      available: true,
    },
    uid(),
  );
  const op = operator();
  try {
    const old = await op.query(
      "SELECT price,days FROM subscriptions WHERE tenant_id=$1",
      [a.tenant],
    );
    assert.equal(old.rows[0].price, "100");
    assert.equal(old.rows[0].days, 7);
    await op.query(
      "UPDATE subscriptions SET starts_at=now()-interval '8 days',ends_at=now()-interval '1 second' WHERE tenant_id=$1",
      [a.tenant],
    );
    assert.equal((await dashboard(a.token)).entitlement, "EXPIRED");
    await assert.rejects(
      changePortal(a.token, { ...save, profileId: p.id }, uid()),
      { status: 403 },
    );
    await assert.rejects(publicPortal(slug, label()), { status: 404 });
    const expired = (
      await op.query("SELECT ends_at FROM subscriptions WHERE tenant_id=$1", [
        a.tenant,
      ])
    ).rows[0].ends_at.toISOString();
    const renewal = await changeSubscription(
      f.admin,
      {
        customerId: a.id,
        planId: f.plan,
        action: "RENEW",
        expectedEnd: expired,
      },
      uid(),
    );
    await assert.rejects(
      changeSubscription(
        f.admin,
        {
          action: "RENEW",
          customerId: a.id,
          planId: f.plan,
          expectedEnd: expired,
        },
        uid(),
      ),
      { status: 409 },
    );
    assert.equal(renewal.price, "250");
    assert.equal((await publicPortal(slug, label())).slug, slug);
    const period2 = await changeSubscription(
      f.admin,
      {
        customerId: a.id,
        planId: f.plan,
        action: "RENEW",
        expectedEnd: renewal.endsAt,
      },
      uid(),
    );
    assert.equal(
      Date.parse(period2.endsAt) - Date.parse(renewal.endsAt),
      9 * 86400000,
    );
    await changeSubscription(
      f.admin,
      { customerId: a.id, action: "REVOKE" },
      uid(),
    );
    assert.equal((await dashboard(a.token)).entitlement, "REVOKED");
    await assert.rejects(publicPortal(slug, label()), { status: 404 });
    await changeSubscription(
      f.admin,
      { customerId: a.id, planId: f.plan, action: "ACTIVATE" },
      uid(),
    );
    await changeAccount(
      f.admin,
      { customerId: a.id, action: "SUSPEND" },
      uid(),
    );
    await assert.rejects(dashboard(a.token), { status: 401 });
    await assert.rejects(login(a.email, a.password, label()), { status: 401 });
    await assert.rejects(publicPortal(slug, label()), { status: 404 });
    await changeAccount(
      f.admin,
      { customerId: a.id, action: "RESTORE" },
      uid(),
    );
    assert.equal((await publicPortal(slug, label())).name, save.name);
    await assert.rejects(dashboard(a.token), { status: 401 });
    const restored = await login(a.email, a.password, label());
    const reset = await changeAccount(f.admin, { customerId: a.id, action: 'RESET' }, uid());
    assert.deepEqual(reset, { id: a.id, email: a.email });
    assert.equal((await dashboard(restored.token)).entitlement, 'ACTIVE');
    assert.equal((await login(a.email, a.password, label())).mustChangePassword, false);
    const token = await customerPasswordToken(a.email, 'reset');
    const next = opaque();
    assert.equal(await recovery.consume(token, next, label()), 'changed');
    await assert.rejects(dashboard(restored.token), { status: 401 });
    await assert.rejects(login(a.email, a.password, label()), { status: 401 });
    assert.equal((await dashboard((await login(a.email, next, label())).token)).entitlement, 'ACTIVE');
    assert.equal(await recovery.consume(token, opaque(), label()), 'invalid');
    const events = await op.query(
      "SELECT action FROM subscription_events WHERE tenant_id=$1 ORDER BY created_at",
      [a.tenant],
    );
    assert.deepEqual(
      events.rows.map((e) => e.action),
      ["ACTIVATE", "RENEW", "RENEW", "REVOKE", "ACTIVATE"],
    );
    const notices=await op.query("SELECT kind FROM notification_outbox WHERE scope_id IN ($1,$2)",[a.tenant,a.id]);
    const count=(kind:string)=>notices.rows.filter(row=>row.kind===kind).length;
    assert.equal(count("subscription.activated"),1);
    assert.equal(count("subscription.reactivated"),2);
    assert.equal(count("subscription.renewed"),1);
    assert.equal(count("subscription.revoked"),1);
    assert.equal(count("account.deactivated"),1);
    assert.equal(count("account.reactivated"),1);
    assert.equal(count("account.password-updated"),1);

  } finally {
    await op.end();
  }
});
test("tautan pengaturan sekali pakai, pengiriman ulang, dan pemulihan akun legacy", async () => {
  const f = await foundation(), email = label() + "@example.invalid";
  assert.equal(createCustomerInput.safeParse({ email, password: "manual override" }).success, false);
  const account = await createCustomer(f.admin, { email }, uid());
  assert.deepEqual(account, { id: account.id, email });
  const first = await customerPasswordToken(email, 'setup');
  await assert.rejects(login(email, first, label()), { status: 401 });
  await assert.rejects(changeAccount(f.admin, { customerId: account.id, action: 'RESEND_SETUP' }, uid()), { status: 429 });
  const op = operator();
  const controlDb = control();
  try {
    await controlDb.query("UPDATE customer_password_tokens SET expires_at=now()-interval '1 second',issued_at=now()-interval '2 minutes' WHERE account_id=$1", [account.id]);
    assert.equal(await recovery.consume(first, opaque(), label()), 'expired');

    // A legacy hash-less account can still carry a pre-SMTP credential row.
    const legacy = opaque();
    await op.query("INSERT INTO credentials(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 minutes')", [account.id, digest(legacy)]);
    await assert.rejects(login(email, legacy, label()), { status: 401 });
    await changeAccount(f.admin, { customerId: account.id, action: 'RESEND_SETUP' }, uid());
    const setup = await customerPasswordToken(email, 'setup');
    assert.notEqual(first, setup);
    assert.equal(await recovery.consume(first, opaque(), label()), 'invalid');
    const next = opaque();
    const simultaneous = await Promise.all([recovery.consume(setup, next, label()), recovery.consume(setup, next, label())]);
    assert.deepEqual(simultaneous.sort(), ['changed', 'invalid']);
    assert.equal((await op.query("SELECT count(*)::int AS n FROM credentials WHERE user_id=$1", [account.id])).rows[0].n, 0);
    assert.equal((await dashboard((await login(email, next, label())).token)).entitlement, 'PENDING');

    const old = opaque();
    const legacyHash = await hashPassword(old);
    await op.query("UPDATE accounts SET password_hash=$1,must_change_password=true,temporary_password_expires_at=now()+interval '1 minute' WHERE id=$2", [legacyHash, account.id]);
    const restricted = await login(email, old, label());
    assert.equal(restricted.mustChangePassword, true);
    await assert.rejects(dashboard(restricted.token), { status: 401 });
    await op.query("UPDATE accounts SET temporary_password_expires_at=now()-interval '1 second' WHERE id=$1", [account.id]);
    await assert.rejects(login(email, old, label()), { status: 401 });
    await assert.rejects(changeCustomerPassword(restricted.token, "", opaque(), uid()), { status: 401 });
  } finally { await Promise.all([op.end(), controlDb.end()]); }
});

test("Reset mandiri preserva langganan kedaluwarsa dan mengecualikan admin dan akun ditangguhkan", async () => {
  const f = await foundation(), a = await f.customer(), suspended = await f.customer(false);
  const admin = await syntheticAdmin();
  const op = operator();
  const controlDb = control();
  try {
    await op.query("UPDATE subscriptions SET starts_at=now()-interval '8 days',ends_at=now()-interval '1 second' WHERE tenant_id=$1", [a.tenant]);
    await changeAccount(f.admin, { customerId: suspended.id, action: 'SUSPEND' }, uid());
    for (const email of [a.email, suspended.email, admin.email, label() + '@example.invalid']) {
      assert.equal(await recovery.request(' ' + email.toUpperCase() + ' ', label()), undefined);
    }
    const reset = await customerPasswordToken(a.email, 'reset');
    const next = opaque();
    assert.equal(await recovery.consume(reset, next, label()), 'changed');
    await assert.rejects(dashboard(a.token), { status: 401 });
    assert.equal((await dashboard((await login(a.email, next, label())).token)).entitlement, 'EXPIRED');
    const { rows } = await controlDb.query("SELECT a.email FROM customer_password_tokens t JOIN accounts a ON a.id=t.account_id WHERE t.purpose='reset' AND a.email=ANY($1)", [[a.email, suspended.email, admin.email]]);
    assert.deepEqual(rows, [{ email: a.email }]);
  } finally { await Promise.all([op.end(), controlDb.end()]); }
});

test("Hak update email Cash hanya untuk akun pelanggan melalui control role", async () => {
  const admin = await syntheticAdmin(), pool = control();
  try {
    const { rows: [privileges] } = await pool.query(`
      SELECT has_column_privilege('cash_control','accounts','email','UPDATE') AS control_email,
        has_column_privilege('cash_tenant','accounts','email','UPDATE') AS tenant_email,
        has_column_privilege('cash_public','accounts','email','UPDATE') AS public_email,
        has_column_privilege('cash_control','accounts','role','UPDATE') AS control_role,
        has_column_privilege('cash_control','accounts','id','UPDATE') AS control_id`);
    assert.deepEqual(privileges, { control_email:true, tenant_email:false, public_email:false, control_role:false, control_id:false });
    await assert.rejects(pool.query("UPDATE accounts SET email=$1 WHERE email=$2", [label()+"@example.invalid",admin.email]), { code:"42501" });
    assert.equal((await pool.query("SELECT id FROM accounts WHERE email=$1",[admin.email])).rowCount,1);
  } finally { await pool.end(); }
});

test("Konfirmasi email mempertahankan password, UUID dan langganan", async () => {
  const f = await foundation(), a = await f.customer(), other = await f.customer();
  const email = label() + "@example.invalid";
  const input = { customerId: a.id, action: "CHANGE_EMAIL" as const, previousEmail: a.email, email };
  const controlDb = control();
  try {
    await recovery.request(a.email, label());
    const oldToken = await customerPasswordToken(a.email, 'reset');
    const before = await dashboard(a.token);
    const account = () => controlDb.query("SELECT password_hash,email_verified_at FROM accounts WHERE id=$1", [a.id]).then(q => q.rows[0]);
    const oldHash = (await account()).password_hash;
    await assert.rejects(changeAccount(a.token, input, uid()), { status: 403 });
    assert.deepEqual(await changeAccount(f.admin, input, uid()), { id: a.id, email: a.email });
    await assert.rejects(changeAccount(f.admin, { ...input, customerId: other.id, previousEmail: other.email }, uid()), { status: 409 });
    await dashboard(a.token);
    await login(a.email, a.password, label());
    await assert.rejects(login(email, a.password, label()), { status: 401 });
    const first = await customerPasswordToken(email, 'email-change');
    await changeAccount(f.admin, { customerId: a.id, action: 'RESEND_EMAIL' }, uid());
    const second = await customerPasswordToken(email, 'email-change');
    assert.equal(await recovery.confirmEmailChange(first, label()), 'invalid');
    await changeAccount(f.admin, { customerId: a.id, action: 'CANCEL_EMAIL' }, uid());
    assert.equal(await recovery.confirmEmailChange(second, label()), 'invalid');
    await changeAccount(f.admin, input, uid());
    const third = await customerPasswordToken(email, 'email-change');
    const result = await Promise.all([recovery.confirmEmailChange(third, label()), recovery.confirmEmailChange(third, label())]);
    assert.deepEqual(result.sort(), ['changed','invalid']);
    await assert.rejects(dashboard(a.token), { status: 401 });
    assert.equal(await recovery.consume(oldToken, opaque(), label()), 'invalid');
    await assert.rejects(login(a.email, a.password, label()), { status: 401 });
    assert.equal((await dashboard((await login(email, a.password, label())).token)).entitlement, before.entitlement);
    assert.equal((await account()).password_hash, oldHash);
    assert.ok((await account()).email_verified_at instanceof Date);
    await adminOverview(f.admin);
    await dashboard(other.token);
    const { rows: [notice] } = await controlDb.query("SELECT status,payload FROM customer_email_change_notices WHERE account_id=$1", [a.id]);
    assert.equal(notice.status, "queued");
    assert.ok(!notice.payload.includes(a.email));
  } finally { await controlDb.end(); }
});

test("slug global bersaing, tombstone draft, publikasi terkunci dan arsip", async () => {
  const f = await foundation(),
    a = await f.customer(),
    b = await f.customer(),
    slug = "kas-" + label();
  const save = { action: "SAVE" as const, name: "Kas sintetis", slug };
  await assert.rejects(
    changePortal(a.token, { ...save, slug: "admin" }, uid()),
    { status: 400 },
  );
  const results = await Promise.allSettled(
    [a, b].map((c) => changePortal(c.token, save, uid())),
  );
  assert.equal(results.filter((s) => s.status === "fulfilled").length, 1);
  const [winner, loser] = results[0].status === "fulfilled" ? [a, b] : [b, a];
  const p = (await dashboard(winner.token)).profile!;
  const fresh = "kas-" + label();
  await changePortal(
    winner.token,
    { ...save, slug: fresh, profileId: p.id },
    uid(),
  );
  await assert.rejects(changePortal(loser.token, save, uid()), {
    code: "P2002",
  });
  await changePortal(
    winner.token,
    { action: "PUBLISH", profileId: p.id },
    uid(),
  );
  await assert.rejects(
    changePortal(winner.token, { ...save, profileId: p.id }, uid()),
    { status: 409 },
  );
  await changePortal(
    winner.token,
    { action: "ARCHIVE", profileId: p.id },
    uid(),
  );
  await assert.rejects(publicPortal(fresh, label()), { status: 404 });
  await assert.rejects(
    changePortal(loser.token, { ...save, slug: fresh }, uid()),
    { code: "P2002" },
  );
});

test("deskripsi paket publik dapat diubah admin, bukan pelanggan; paket arsip tidak tampil", async () => {
  const f = await foundation();
  const customer = await f.customer();
  const plan = { name: "Deskripsi " + label(), days: 30, price: "0", available: true, description: "Cocok untuk komunitas." };
  const created = await savePlan(f.admin, plan, uid());
  try {
    assert.equal((await publicPlans()).find((p) => p.name === plan.name)?.description, plan.description);
    const admin = await adminOverview(f.admin);
    assert.equal(admin.plans.find((p) => p.id === created.id)?.description, plan.description);
    assert(admin.plans.every((p, index, all) => index === 0 || BigInt(all[index - 1].price) <= BigInt(p.price)));
    await assert.rejects(savePlan(customer.token, { ...plan, id: created.id, description: "Tidak boleh" }, uid()));
    const { description: original, ...withoutDescription } = plan;
    await savePlan(f.admin, { ...withoutDescription, id: created.id }, uid());
    assert.equal((await publicPlans()).find((p) => p.name === plan.name)?.description, original);
    await savePlan(f.admin, { ...plan, id: created.id, description: "Deskripsi baru" }, uid());
    assert.equal((await publicPlans()).find((p) => p.name === plan.name)?.description, "Deskripsi baru");
  } finally {
    await savePlan(f.admin, { ...plan, id: created.id, available: false }, uid());
  }
  assert.equal((await publicPlans()).some((p) => p.name === plan.name), false);
});

test("admin dapat mengganti kata sandi sendiri dan sesi lama dicabut", async () => {
  const admin=await syntheticAdmin(), next=opaque();
  const first=await login(admin.email,admin.password,label(),"admin"), second=await login(admin.email,admin.password,label(),"admin");
  await assert.rejects(changeAdminPassword(first.token,"salah",next,uid()),{status:400});
  const f=await foundation(), customer=await f.customer();
  await assert.rejects(changeAdminPassword(customer.token,customer.password,next,uid()),{status:403});
  const fresh=await changeAdminPassword(first.token,admin.password,next,uid());
  await assert.rejects(adminOverview(first.token),{status:401});
  await assert.rejects(sessionChange(second.token,true,"admin"),{status:401});
  await adminOverview(fresh);
  await assert.rejects(login(admin.email,admin.password,label(),"admin"),{status:401});
  await login(admin.email,next,label(),"admin");
});
