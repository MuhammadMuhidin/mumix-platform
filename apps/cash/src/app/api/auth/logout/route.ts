import { z } from "zod";
import { NextResponse } from "next/server";
import { mutation } from "@/shared/http";
import { Fault } from "@/shared/errors";
import { sessionChange } from "@/modules/auth/service";
import { ADMIN_SESSION, SESSION, CSRF, cookieOptions } from "@/modules/auth/secrets";
import {endSessionUrl,ssoRequired} from "@/modules/auth/admin-sso.mjs";
export const POST = mutation(z.strictObject({ admin: z.boolean().default(false) }), async ({ req, token }, { admin }) => {
  const adminSso = admin && ssoRequired();
  try {
    await sessionChange(adminSso ? req.cookies.get(ADMIN_SESSION)?.value : token, false);
  } catch (error) {
    // Already invalid/revoked/expired is a successful logout; DB failures are not.
    if (!(error instanceof Fault && error.status === 401)) throw error;
  }
  const res = NextResponse.json({ ok: true, redirectTo: adminSso ? endSessionUrl() : null });
  for (const name of adminSso ? [ADMIN_SESSION] : [SESSION, CSRF])
    res.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
  return res;
});
