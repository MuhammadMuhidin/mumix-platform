import { cookies } from "next/headers";
import { redirect, forbidden } from "next/navigation";
import { sessionCookies, tokenPattern, type SessionArea } from "@/modules/auth/secrets";
import { passwordIdentity } from "@/modules/auth/guards";
import { db } from "./db";
import { Fault } from "./errors";
export async function protectedPage<T>(
  area: SessionArea, load: (token: string | undefined) => Promise<T>,
) {
  const token = (await cookies()).get(sessionCookies[area])?.value;
  try {
    return await load(token);
  } catch (e) {
    if (e instanceof Fault && e.status === 401) redirect(area === "admin" ? "/login?area=admin" : "/login?area=customer");
    if (e instanceof Fault && e.status === 403) forbidden();
    throw e;
  }
}

/** Resolve only a validated destination; never expose the token or actor to the UI. */
export async function sessionDashboard(area: SessionArea): Promise<"/admin" | "/dashboard" | "/dashboard/change-password" | null> {
  const token = (await cookies()).get(sessionCookies[area])?.value;
  if (!token || !tokenPattern.test(token)) return null;
  try {
    const actor = await db("control").$transaction((tx) => passwordIdentity(tx, token));
    if (area === "admin" && actor.role === "ADMIN" && actor.tenant_id === null) return "/admin";
    if (area === "customer" && actor.role === "CUSTOMER" && actor.tenant_id) return actor.must_change_password?"/dashboard/change-password":"/dashboard";
    return null;
  } catch (e) {
    if (e instanceof Fault && e.status === 401) return null;
    throw e;
  }
}
