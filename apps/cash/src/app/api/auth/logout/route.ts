import { z } from "zod";
import { NextResponse } from "next/server";
import { mutation } from "@/shared/http";
import { Fault } from "@/shared/errors";
import { sessionChange } from "@/modules/auth/service";
import { sessionCookies, cookieOptions } from "@/modules/auth/secrets";
export const POST = mutation(z.strictObject({ area: z.enum(["admin", "customer"]).default("customer") }), async ({ req }, { area }) => {
  const name = sessionCookies[area];
  const token = req.cookies.get(name)?.value;
  try {
    await sessionChange(token, false, area);
  } catch (error) {
    // Already invalid/revoked/expired is a successful logout; DB failures are not.
    if (!(error instanceof Fault && error.status === 401)) throw error;
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
  return res;
});
