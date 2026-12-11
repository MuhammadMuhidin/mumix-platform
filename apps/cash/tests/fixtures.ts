import { opaque } from "../src/modules/auth/secrets";
import { login } from "../src/modules/auth/service";
import { recovery } from '../src/modules/auth/customer-recovery';
import { createCustomer } from "../src/modules/customer-admin/service";
import {
  savePlan,
  changeSubscription,
} from "../src/modules/subscription/service";
import { operator, syntheticAdmin, label, uid, customerPasswordToken } from "./synthetic";
export { operator, control, syntheticAdmin, label, uid, customerPasswordToken } from "./synthetic";
export async function foundation() {
  const admin = await syntheticAdmin();
  const { token } = await login(admin.email, admin.password, label(), "admin");
  const plan = await savePlan(
    token,
    { name: "Paket uji " + label(), days: 7, price: "100", available: true },
    uid(),
  );
  async function customer(active = true) {
    const email = label() + "@example.invalid",
      password = opaque();
    const c = await createCustomer(token, { email }, uid());
    const setupToken = await customerPasswordToken(email, 'setup');
    if (await recovery.consume(setupToken, password, label()) !== 'changed') throw Error('Setup fixture gagal.');
    const s = await login(email, password, label());
    if (active)
      await changeSubscription(
        token,
        { customerId: c.id, action: "ACTIVATE", planId: plan.id },
        uid(),
      );
    const pool = operator();
    try {
      const t = await pool.query("SELECT id FROM tenants WHERE owner_id=$1", [
        c.id,
      ]);
      return {
        id: c.id,
        tenant: t.rows[0].id as string,
        token: s.token,
        email,
        password,
        setupToken,
      };
    } finally {
      await pool.end();
    }
  }
  return { admin: token, plan: plan.id, customer };
}
