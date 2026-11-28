import { expect, type APIRequestContext } from "@playwright/test";
import { label, syntheticAdmin, uid } from "../synthetic";

export async function post(
  client: APIRequestContext,
  path: string,
  data: Record<string, unknown>,
) {
  const { token } = await (await client.get("/api/auth/csrf")).json();
  const response = await client.post(path, {
    data,
    headers: { Origin: process.env.APP_ORIGIN!, "X-CSRF-Token": token },
  });
  expect(response.status()).toBe(200);
  return response.json();
}
export async function openCustomer(
  request: APIRequestContext,
  customerClient: APIRequestContext,
) {
  const admin = await syntheticAdmin();
  await post(request, "/api/auth/login", {
    email: admin.email,
    password: admin.password,
  });
  const plan = await post(request, "/api/admin/plans", {
    name: label(),
    days: 7,
    price: "0",
    available: true,
  });
  const customer = await post(request, "/api/admin/customers", {
    email: label() + "@example.invalid",
  });
  await post(request, "/api/admin/subscriptions", {
    action: "ACTIVATE",
    customerId: customer.id,
    planId: plan.id,
  });
  expect(
    (await request.get("/api/customer/finance?view=ledger")).status(),
  ).toBe(403);
  await post(customerClient, "/api/auth/redeem", {
    credential: customer.credential,
    password: uid(),
  });
  return { customer, plan };
}
