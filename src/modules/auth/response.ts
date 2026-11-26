import { NextResponse } from "next/server";
import { cookieOptions, SESSION } from "./secrets";
export function sessionResponse(role: string, token: string) {
  const res = NextResponse.json({ role });
  res.cookies.set(SESSION, token, { ...cookieOptions, maxAge: 43200 });
  return res;
}
