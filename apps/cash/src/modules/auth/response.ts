import { NextResponse } from "next/server";
import { cookieOptions, sessionCookies, SESSION_SECONDS } from "./secrets";
export function sessionResponse(role: string, token: string, mustChangePassword = false) {
  const res = NextResponse.json({ role, ...(mustChangePassword?{mustChangePassword:true}:{}) });
  res.cookies.set(sessionCookies[role === "ADMIN" ? "admin" : "customer"], token, { ...cookieOptions, maxAge: SESSION_SECONDS });
  return res;
}
