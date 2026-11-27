import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { foundation, uid } from "../fixtures";
import { changeFinance } from "../../src/modules/finance/service";

test("tabel Phase 2 memakai FORCE RLS, grant minimum dan FK tenant komposit", async () => {
  const tables = [
    "members",
    "memberships",
    "categories",
    "ledger_entries",
    "contribution_types",
    "contribution_rates",
    "invoices",
    "receipts",
    "finance_requests",
  ];
  const f = await foundation(),
    a = await f.customer(),
    b = await f.customer();
  const cat = await changeFinance(
    b.token,
    { action: "CATEGORY", key: uid(), name: "Umum", direction: "INCOME" },
    uid(),
  );
  for (const boundary of ["CONTROL", "PUBLIC", "TENANT"]) {
    const pool = new Pool({
      connectionString: process.env[boundary + "_DATABASE_URL"],
      max: 1,
    });
    const c = await pool.connect();
    try {
      for (const table of tables) {
        const rights = await c.query(
          "SELECT relforcerowsecurity,relrowsecurity,has_table_privilege(current_user,oid,'SELECT') AS readable,has_table_privilege(current_user,oid,'DELETE') AS deletable FROM pg_class WHERE oid=$1::regclass",
          [table],
        );
        assert.deepEqual(rights.rows[0], {
          relforcerowsecurity: true,
          relrowsecurity: true,
          readable: boundary === "TENANT",
          deletable: false,
        });
      }
      if (boundary !== "TENANT") continue;
      assert.equal((await c.query("SELECT id FROM categories")).rowCount, 0);
      await c.query("BEGIN");
      await c.query(
        "SELECT set_config('cash.tenant',$1,true),set_config('cash.actor',$2,true),set_config('cash.request',$3,true)",
        [a.tenant, a.id, uid()],
      );
      assert.equal(
        (await c.query("SELECT id FROM categories WHERE id=$1", [cat.id]))
          .rowCount,
        0,
      );
      await c.query("SAVEPOINT denied");
      await assert.rejects(
        c.query(
          "INSERT INTO categories(tenant_id,name,direction) VALUES ($1,'Sintetis','EXPENSE')",
          [b.tenant],
        ),
        { code: "42501" },
      );
      await c.query("ROLLBACK TO denied");
      await assert.rejects(
        c.query(
          "INSERT INTO ledger_entries(tenant_id,actor_id,kind,direction,amount,effective_on,note,category_id) VALUES ($1,$2,'DIRECT','INCOME',1,current_date,'Sintetis',$3)",
          [a.tenant, a.id, cat.id],
        ),
        { code: "23503" },
      );
      await c.query("ROLLBACK");
    } finally {
      c.release();
      await pool.end();
    }
  }
});
