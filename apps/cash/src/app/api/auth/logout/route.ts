import { z } from "zod";
import { NextResponse } from "next/server";
import { mutation } from "@/shared/http";
import { Fault } from "@/shared/errors";
import { sessionChange } from "@/modules/auth/service";
import { SESSION, CSRF, cookieOptions } from "@/modules/auth/secrets";
import {db} from "@/shared/db";
import {passwordIdentity} from "@/modules/auth/guards";
import {endSessionUrl} from "@/modules/auth/admin-sso.mjs";
export const POST = mutation(z.strictObject({}), async ({ token }) => {
  let redirectTo:string|null=null;
  try {
    const actor=await db('control').$transaction(tx=>passwordIdentity(tx,token));
    if(actor.sso)redirectTo=endSessionUrl();
    await sessionChange(token, false);
  } catch (error) {
    // Already invalid/revoked/expired is a successful logout; DB failures are not.
    if (!(error instanceof Fault && error.status === 401)) throw error;
  }
  const res = NextResponse.json({ ok: true, redirectTo });
  for (const name of [SESSION, CSRF])
    res.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
  return res;
});
