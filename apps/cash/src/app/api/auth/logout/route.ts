import { z } from "zod";
import { NextResponse } from "next/server";
import { mutation } from "@/shared/http";
import { Fault } from "@/shared/errors";
import { sessionChange } from "@/modules/auth/service";
import { SESSION, CSRF, cookieOptions } from "@/modules/auth/secrets";
export const POST = mutation(z.strictObject({}), async ({ token }) => {
  try {
    await sessionChange(token, false);
  } catch (error) {
    // Already invalid/revoked/expired is a successful logout; DB failures are not.
    if (!(error instanceof Fault && error.status === 401)) throw error;
  }
  const res = NextResponse.json({ ok: true });
  for (const name of [SESSION, CSRF])
    res.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
  return res;
});
