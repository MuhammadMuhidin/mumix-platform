import { z } from "zod";
import { NextResponse } from "next/server";
import { mutation } from "@/shared/http";
import { sessionChange } from "@/modules/auth/service";
import { sessionCookies, cookieOptions } from "@/modules/auth/secrets";
export const POST = mutation(z.strictObject({ area: z.enum(["admin", "customer"]).default("customer") }), async ({ req }, { area }) => {
  const name = sessionCookies[area];
  const token = req.cookies.get(name)?.value;
  const fresh = await sessionChange(token, true, area);
  const res = NextResponse.json({ ok: true });
  if (fresh) res.cookies.set(name, fresh.token, { ...cookieOptions, expires: fresh.expiresAt });
  return res;
});
