import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { customerPasswordToken, label, syntheticAdmin, uid } from "../synthetic";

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
    area: "admin",
  });
  const plan = await post(request, "/api/admin/plans", {
    name: label(),
    days: 7,
    price: "0",
    available: true,
  });
  const email=label()+"@example.invalid";
  const customer = await post(request, "/api/admin/customers", { email });
  await post(request, "/api/admin/subscriptions", {
    action: "ACTIVATE",
    customerId: customer.id,
    planId: plan.id,
  });
  expect(
    (await request.get("/api/customer/finance?view=ledger")).status(),
  ).toBe(401);
  expect(customer).not.toHaveProperty('credential');
  expect((await customerClient.get("/api/customer/finance?view=ledger")).status()).toBe(401);
  const password = uid();
  const token = await customerPasswordToken(email, 'setup');
  const result = await post(customerClient, '/api/auth/password-email/change', { token, password, confirmation: password });
  expect(result.status).toBe('changed');
  const current = await post(customerClient, '/api/auth/login', { email, password });
  expect(current.mustChangePassword).toBe(false);
  return { customer, plan };
}

export async function submitMemberProof(visitor: Page, slug: string) {
  // Upload includes CSRF, image processing, ClamAV and storage before the UI can confirm.
  const [response] = await Promise.all([
    visitor.waitForResponse(
      (result) =>
        result.request().method() === "POST" &&
        result.url() === new URL("/api/public/" + slug + "/proofs", visitor.url()).href,
      { timeout: 30_000 },
    ),
    visitor.getByRole("button", { name: "Kirim bukti", exact: true }).click(),
  ]);
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ submitted: true });
  await expect(visitor.locator("output")).toContainText("Menunggu verifikasi");
}
