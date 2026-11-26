import { NextResponse } from "next/server";
import { endpoint } from "@/shared/http";
import {
  CSRF,
  cookieOptions,
  opaque,
  tokenPattern,
} from "@/modules/auth/secrets";
export const GET = endpoint(async ({ req }) => {
  const existing = req.cookies.get(CSRF)?.value;
  const token = existing && tokenPattern.test(existing) ? existing : opaque();
  const response = NextResponse.json({ token });
  response.cookies.set(CSRF, token, cookieOptions);
  return response;
});
