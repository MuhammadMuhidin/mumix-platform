import { NextResponse } from "next/server";
import { z } from "zod";
import { mutation } from "@/shared/http";
import { financeRead } from "@/modules/finance/service";
import { views } from "@/modules/finance/input";
import { sealSearch, searchCookie } from "@/shared/private-search";
import { cookieOptions } from "@/modules/auth/secrets";
import { unauthenticated } from "@/shared/errors";

export const POST = mutation(z.strictObject({ view: z.enum(views), q: z.string().trim().max(100) }), async ({ token }, input) => {
  await financeRead(token, async () => undefined);
  if (!token) throw unauthenticated();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(searchCookie(input.view), input.q ? sealSearch(input.q, token, input.view) : "", { ...cookieOptions, maxAge: input.q ? 1800 : 0 });
  return response;
});
