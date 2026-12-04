import { z } from "zod";
import {TOTP_CHALLENGE,cancelChallenge} from "@/modules/auth/admin-totp";
import { NextResponse } from "next/server";
import { mutation } from "@/shared/http";
import { Fault } from "@/shared/errors";
import { sessionChange } from "@/modules/auth/service";
import { SESSION, CSRF, cookieOptions } from "@/modules/auth/secrets";
export const POST = mutation(z.strictObject({}), async ({ token, req }) => {
  try {
    await sessionChange(token, false);
  } catch (error) {
    // Already invalid/revoked/expired is a successful logout; DB failures are not.
    if (!(error instanceof Fault && error.status === 401)) throw error;
  }
  await cancelChallenge(req.cookies.get(TOTP_CHALLENGE)?.value);
  const res = NextResponse.json({ ok: true });
  for (const name of [SESSION, CSRF,TOTP_CHALLENGE])
    res.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
  return res;
});
