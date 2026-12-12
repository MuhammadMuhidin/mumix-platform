import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { foundation, uid, label, operator } from "../fixtures";
import { dashboard, changePortal } from "../../src/modules/tenant/service";
import { adminOverview } from "../../src/modules/customer-admin/service";
import { sessionChange, rotateSession } from "../../src/modules/auth/service";
import { digest } from "../../src/modules/auth/secrets";
import { limit } from "../../src/shared/rate-limit";
test("guard role/objek/sesi, rotasi, logout, idle dan absolute expiry", async () => {
  const f = await foundation(),
    a = await f.customer(),
    b = await f.customer();
  await assert.rejects(dashboard(undefined), { status: 401 });
  await assert.rejects(adminOverview(a.token), { status: 403 });
  await assert.rejects(dashboard(f.admin), { status: 403 });
  const p = await changePortal(
    b.token,
    { action: "SAVE", name: "B", slug: "kas-" + label() },
    uid(),
  );
  await assert.rejects(
    changePortal(a.token, { action: "ARCHIVE", profileId: p.id }, uid()),
    { status: 404 },
  );
  const expiryPool = operator();
  const expiry = await expiryPool.query("SELECT expires_at FROM sessions WHERE token_hash=$1", [digest(a.token)]).finally(()=>expiryPool.end());
  const rotated = await rotateSession(a.token, "customer");
  assert(rotated);
  assert.equal(rotated.expiresAt.getTime(), new Date(expiry.rows[0].expires_at).getTime());
  const newToken = rotated.token;
  await assert.rejects(dashboard(a.token), { status: 401 });
  assert.equal((await dashboard(newToken)).entitlement, "ACTIVE");
  await sessionChange(newToken, false, "customer");
  await assert.rejects(dashboard(newToken), { status: 401 });
  const op = operator();
  try {
    await op.query(
      "UPDATE sessions SET last_seen=now()-interval '31 minutes' WHERE token_hash=$1",
      [digest(b.token)],
    );
    await assert.rejects(dashboard(b.token), { status: 401 });
    await op.query(
      "UPDATE sessions SET last_seen=now(), expires_at=now() WHERE token_hash=$1",
      [digest(b.token)],
    );
    await assert.rejects(dashboard(b.token), { status: 401 });
  } finally {
    await op.end();
  }
});
test("RLS runtime, connection reuse, FK komposit, ACL admin/publik dan role migrasi", async () => {
  const f = await foundation(),
    a = await f.customer(),
    b = await f.customer();
  const create = (token: string) =>
    changePortal(
      token,
      { action: "SAVE", name: "Kas sintetis", slug: "kas-" + label() },
      uid(),
    );
  const pa = await create(a.token),
    pb = await create(b.token);
  for (const [variable, role] of [
    ["CONTROL_DATABASE_URL", "cash_control"],
    ["TENANT_DATABASE_URL", "cash_tenant"],
    ["PUBLIC_DATABASE_URL", "cash_public"],
  ]) {
    const pool = new Pool({ connectionString: process.env[variable], max: 1 });
    const c = await pool.connect();
    try {
      const rights = await c.query(
        "SELECT current_user,rolsuper,rolbypassrls,rolcreaterole,pg_has_role(current_user,'cash_migrator','MEMBER') AS migrator FROM pg_roles WHERE rolname=current_user",
      );
      assert.deepEqual(rights.rows[0], {
        current_user: role,
        rolsuper: false,
        rolbypassrls: false,
        rolcreaterole: false,
        migrator: false,
      });
      await assert.rejects(c.query("SET ROLE cash_migrator"), {
        code: "42501",
      });
      const relation = await c.query(
        "SELECT relowner=current_user::regrole AS owner,relforcerowsecurity AS force FROM pg_class WHERE oid='profiles'::regclass",
      );
      assert.deepEqual(relation.rows[0], { owner: false, force: true });
      if (role !== "cash_tenant") {
        for (const table of [
          "profiles",
          "tenant_audit_events",
          "slug_registry",
        ])
          await assert.rejects(c.query("SELECT * FROM " + table), {
            code: "42501",
          });
        continue;
      }
      assert.equal((await c.query("SELECT id FROM profiles")).rowCount, 0);
      for (const who of [a, b]) {
        await c.query("BEGIN");
        await c.query("SELECT set_config('cash.tenant',$1,true)", [who.tenant]);
        assert.deepEqual((await c.query("SELECT id FROM profiles")).rows, [
          { id: who === a ? pa.id : pb.id },
        ]);
        await c.query("COMMIT");
        assert.equal((await c.query("SELECT id FROM profiles")).rowCount, 0);
      }
      await c.query("BEGIN");
      await c.query("SELECT set_config('cash.tenant',$1,true)", [a.tenant]);
      assert.equal(
        (
          await c.query("UPDATE profiles SET name='invalide' WHERE id=$1", [
            pb.id,
          ])
        ).rowCount,
        0,
      );
      await c.query("SAVEPOINT check_deny");
      await assert.rejects(
        c.query("INSERT INTO profiles(tenant_id,name) VALUES($1,'interdit')", [
          b.tenant,
        ]),
        { code: "42501" },
      );
      await c.query("ROLLBACK TO check_deny");
      await assert.rejects(
        c.query(
          "INSERT INTO tenant_audit_events(tenant_id,profile_id,actor_id,action,request_id) VALUES($1,$2,$3,'TEST',$4)",
          [a.tenant, pb.id, a.id, uid()],
        ),
        { code: "23503" },
      );
      await c.query("ROLLBACK TO check_deny");
      await assert.rejects(
        c.query("DELETE FROM profiles WHERE id=$1", [pb.id]),
        { code: "42501" },
      );
      await c.query("ROLLBACK");
    } finally {
      c.release();
      await pool.end();
    }
  }
});
test("pembatasan percobaan memakai counter atomik", async () => {
  const key = label(),
    r = await Promise.allSettled(
      Array.from({ length: 7 }, () =>
        limit("control", "security-test", key, 3, 60),
      ),
    );
  assert.equal(r.filter((v) => v.status === "fulfilled").length, 3);
  for (const v of r)
    if (v.status === "rejected") assert.equal(v.reason.status, 429);
});
