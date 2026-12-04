import { cookies } from "next/headers";
import { redirect, forbidden } from "next/navigation";
import { ADMIN_SESSION, SESSION, tokenPattern } from "@/modules/auth/secrets";
import { passwordIdentity } from "@/modules/auth/guards";
import { db } from "./db";
import {ssoRequired} from "@/modules/auth/admin-sso.mjs";
import { Fault } from "./errors";
export async function protectedPage<T>(
  load: (token: string | undefined) => Promise<T>,
  admin = false,
) {
  const adminSso = admin && ssoRequired();
  const token = (await cookies()).get(adminSso ? ADMIN_SESSION : SESSION)?.value;
  try {
    return await load(token);
  } catch (e) {
    if (e instanceof Fault && e.status === 401) redirect(adminSso ? "/api/admin/sso/start" : "/login");
    if (e instanceof Fault && e.status === 403) forbidden();
    throw e;
  }
}

/** Resolve only a validated destination; never expose the token or actor to the UI. */
export async function sessionDashboard(): Promise<"/admin" | "/dashboard" | "/dashboard/change-password" | null> {
  const token = (await cookies()).get(SESSION)?.value;
  if (!token || !tokenPattern.test(token)) return null;
  try {
    const actor = await db("control").$transaction((tx) => passwordIdentity(tx, token));
    if (actor.role === "ADMIN" && actor.tenant_id === null) return "/admin";
    if (actor.role === "CUSTOMER" && actor.tenant_id) return actor.must_change_password?"/dashboard/change-password":"/dashboard";
    return null;
  } catch (e) {
    if (e instanceof Fault && e.status === 401) return null;
    throw e;
  }
}
