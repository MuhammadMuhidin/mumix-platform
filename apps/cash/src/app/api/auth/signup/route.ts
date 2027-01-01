import { NextResponse } from "next/server";
import { z } from "zod";
import { sessionResponse } from "@/modules/auth/response";
import { signup } from "@/modules/auth/signup";
import { mutation } from "@/shared/http";
import { signupResponses } from "@/shared/password-email/signup.mjs";
import { clientAddress } from "@/shared/rate-limit";

const request = z.strictObject({
  action: z.literal("request"),
  email: z.string().max(254),
});
const verify = z.strictObject({
  action: z.literal("verify"),
  email: z.string().max(254),
  code: z.string().max(6),
});
const complete = z.strictObject({
  action: z.literal("complete"),
  email: z.string().max(254),
  proof: z.string().regex(/^[a-f0-9]{64}$/),
  password: z.string().max(128),
});

export const POST = mutation(z.discriminatedUnion("action", [request, verify, complete]), async ({ req }, input) => {
  const ip = clientAddress(req.headers);
  if (input.action === "request") {
    const status = await signup.request(input.email, ip);
    const [httpStatus, message] = signupResponses[status];
    return NextResponse.json(httpStatus < 400 ? { message } : { error: message }, { status: httpStatus });
  }
  if (input.action === "verify") {
    const result = await signup.verify({ email: input.email, code: input.code }, ip);
    if (result.status === "verified") {
      if (!result.proof) throw new Error("SIGNUP_PROOF_MISSING");
      return NextResponse.json({ proof: result.proof });
    }
    const [httpStatus, message] = signupResponses[result.status];
    return NextResponse.json({ error: message }, { status: httpStatus });
  }
  const result = await signup.complete(input, ip);
  if (result.status === "created") {
    if (!result.session) throw new Error("SIGNUP_SESSION_MISSING");
    return sessionResponse("CUSTOMER", result.session);
  }
  const [httpStatus, message] = signupResponses[result.status];
  return NextResponse.json({ error: message }, { status: httpStatus });
});
