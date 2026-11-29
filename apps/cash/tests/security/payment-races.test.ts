import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { Pool, type PoolClient } from "pg";
import { operator, uid } from "../fixtures";
import { paymentFixture } from "../payment-fixture";
import { changeAccount } from "../../src/modules/customer-admin/service";
import { login } from "../../src/modules/auth/service";
import { cashSummary, listFinance } from "../../src/modules/finance/queries";

async function waitForWaiter(c: PoolClient, blocker: number) {
  const deadline = Date.now() + 3000;
  do {
    const { rows } = await c.query(
      "SELECT pid FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))",
      [blocker],
    );
    if (rows.length) return Number(rows[0].pid);
    await delay(15);
  } while (Date.now() < deadline);
  throw Error("Permintaan uji belum menunggu lock.");
}

test("entitlement berakhir setelah guard saat settlement menunggu lock tagihan", async () => {
  const { a, ids, pay, send, snapshot } = await paymentFixture(),
    before = await snapshot();
  const op = operator(),
    runtime = new Pool({ connectionString: process.env.TENANT_DATABASE_URL });
  const c = await runtime.connect(),
    observer = await op.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('cash.tenant',$1,true)", [a.tenant]);
    await c.query("SELECT id FROM invoices WHERE id=$1 FOR UPDATE", [ids[0]]);
    const pid = (await c.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
    const rejected = assert.rejects(send(pay));
    await waitForWaiter(observer, pid);
    await observer.query(
      "UPDATE subscriptions SET starts_at=now()-interval '2 days',ends_at=now()-interval '1 second' WHERE tenant_id=$1",
      [a.tenant],
    );
    await c.query("COMMIT");
    await rejected;
    assert.deepEqual(await snapshot(), before);
  } finally {
    await c.query("ROLLBACK");
    c.release();
    observer.release();
    await runtime.end();
    await op.end();
  }
});

test("suspensi yang memegang lock akun mendahului settlement dalam penerbangan", async () => {
  const { a, f, pay, send } = await paymentFixture();
  const op = operator(),
    c = await op.connect(),
    observer = await op.connect();
  try {
    await c.query("BEGIN");
    const blocker = (await c.query("SELECT pg_backend_pid() AS pid")).rows[0]
      .pid;
    await c.query("SELECT lock_tenant($1)", [a.tenant]);
    const suspended = changeAccount(
      f.admin,
      { customerId: a.id, action: "SUSPEND" },
      uid(),
    );
    const suspender = await waitForWaiter(observer, blocker);
    const refused = assert.rejects(send(pay), { status: 401 });
    await waitForWaiter(observer, suspender);
    await c.query("COMMIT");
    await Promise.all([suspended, refused]);
    await changeAccount(
      f.admin,
      { customerId: a.id, action: "RESTORE" },
      uid(),
    );
    const { token } = await login(a.email, a.password, uid());
    assert.equal((await cashSummary(token)).balance, "0");
    assert.equal(
      (await listFinance(token, { view: "payments" })).rows.length,
      0,
    );
    assert.equal(
      (await listFinance(token, { view: "invoices", filter: "PAID" })).rows
        .length,
      0,
    );
  } finally {
    await c.query("ROLLBACK");
    c.release();
    observer.release();
    await op.end();
  }
});

test("grant dan FK settlement membatasi runtime public, control, dan tenant", async () => {
  const { f, pay, send } = await paymentFixture(),
    b = await f.customer(),
    payment = await send(pay);
  for (const boundary of ["PUBLIC", "CONTROL", "TENANT"]) {
    const pool = new Pool({
        connectionString: process.env[boundary + "_DATABASE_URL"],
      }),
      c = await pool.connect();
    try {
      for (const table of [
        "payments",
        "payment_allocations",
        "proof_tokens",
        "payment_proofs",
      ]) {
        assert.deepEqual(
          (
            await c.query(
              "SELECT relforcerowsecurity AS force,has_table_privilege(current_user,oid,'SELECT') AS readable,has_table_privilege(current_user,oid,'DELETE') AS deletable FROM pg_class WHERE oid=$1::regclass",
              [table],
            )
          ).rows[0],
          { force: true, readable: boundary === "TENANT", deletable: false },
        );
      }
      if (boundary !== "TENANT") {
        await assert.rejects(c.query("SELECT * FROM payment_integrity"), {
          code: "42501",
        });
        continue;
      }
      assert.equal((await c.query("SELECT id FROM payments")).rowCount, 0);
      await c.query("BEGIN");
      await c.query(
        "SELECT set_config('cash.tenant',$1,true),set_config('cash.actor',$2,true),set_config('cash.request',$3,true)",
        [b.tenant, b.id, uid()],
      );
      assert.equal(
        (await c.query("SELECT id FROM payments WHERE id=$1", [payment.id]))
          .rowCount,
        0,
      );
      await assert.rejects(
        c.query(
          "INSERT INTO payment_allocations(tenant_id,payment_id,invoice_id,member_id,amount) VALUES($1,$2,$3,$4,300)",
          [b.tenant, payment.id, pay.invoiceIds[0], uid()],
        ),
        { code: "23503" },
      );
    } finally {
      await c.query("ROLLBACK");
      c.release();
      await pool.end();
    }
  }
});
