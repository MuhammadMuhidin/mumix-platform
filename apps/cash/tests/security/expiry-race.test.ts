import test from "node:test";
import assert from "node:assert/strict";
import { operator, foundation, label, uid } from "../fixtures";
import { changePortal, dashboard } from "../../src/modules/tenant/service";
test("mutasi yang menunggu lock melewati expiry diperiksa ulang dalam transaksi", async () => {
  const f = await foundation(),
    a = await f.customer();
  const op = operator(),
    c = await op.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM tenants WHERE id=$1 FOR UPDATE", [a.tenant]);
    await c.query(
      "UPDATE subscriptions SET starts_at=now()-interval '1 day',ends_at=clock_timestamp()+interval '0.2 second' WHERE tenant_id=$1",
      [a.tenant],
    );
    const result = assert.rejects(
      changePortal(
        a.token,
        { action: "SAVE", name: "Kas uji", slug: "kas-" + label() },
        uid(),
      ),
      { status: 403 },
    );
    await c.query("SELECT pg_sleep(0.3)");
    await c.query("COMMIT");
    await result;
    assert.equal((await dashboard(a.token)).profile, null);
  } finally {
    await c.query("ROLLBACK");
    c.release();
    await op.end();
  }
});
