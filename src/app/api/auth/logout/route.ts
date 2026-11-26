import { z } from "zod";
import { NextResponse } from "next/server";
import { mutation } from "@/shared/http";
import { sessionChange } from "@/modules/auth/service";
import { SESSION, CSRF, cookieOptions } from "@/modules/auth/secrets";
export const POST = mutation(z.strictObject({}), async ({ token }) => {
  await sessionChange(token, false);
  const res = NextResponse.json({ ok: true });
  for (const name of [SESSION, CSRF])
    res.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
  return res;
});
