import { z } from "zod";
import { NextResponse } from "next/server";
import { mutation } from "@/shared/http";
import { sessionChange } from "@/modules/auth/service";
import { SESSION, cookieOptions } from "@/modules/auth/secrets";
export const POST = mutation(z.strictObject({}), async ({ token }) => {
  const fresh = await sessionChange(token, true);
  const res = NextResponse.json({ ok: true });
  if (fresh) res.cookies.set(SESSION, fresh, cookieOptions);
  return res;
});
