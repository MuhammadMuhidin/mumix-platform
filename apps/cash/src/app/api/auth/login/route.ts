import { z } from "zod";
import {NextResponse} from "next/server";
import {TOTP_CHALLENGE,cancelChallenge} from "@/modules/auth/admin-totp";
import {SESSION,cookieOptions} from "@/modules/auth/secrets";
import { mutation } from "@/shared/http";
import { clientAddress } from "@/shared/rate-limit";
import { emailSchema } from "@/modules/customer-admin/service";
import { login } from "@/modules/auth/service";
import { sessionResponse } from "@/modules/auth/response";
export const POST = mutation(
  z.strictObject({ email: emailSchema, password: z.string().min(1).max(256) }),
  async ({ req, token }, i) => {
    const session = await login(
      i.email,
      i.password,
      clientAddress(req.headers),
      token,
    );
    if(session.challenge){
      const res=NextResponse.json({totpRequired:true});
      res.cookies.set(SESSION,'',{...cookieOptions,maxAge:0});
      res.cookies.set(TOTP_CHALLENGE,session.challenge,{...cookieOptions,maxAge:300});return res;
    }
    await cancelChallenge(req.cookies.get(TOTP_CHALLENGE)?.value);
    const res=sessionResponse(session.role,session.token,session.mustChangePassword);
    res.cookies.set(TOTP_CHALLENGE,'',{...cookieOptions,maxAge:0});return res;
  },
);
