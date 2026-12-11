import { z } from "zod";
import { mutation } from "@/shared/http";
import { changeCustomerPassword } from "@/modules/auth/service";
import { NextResponse } from "next/server";
import { cookieOptions, sessionCookies } from "@/modules/auth/secrets";
const password = z.string().min(15).max(128);
export const POST = mutation(z.strictObject({current:z.string().max(256),password,confirmation:password}).refine(i=>i.password===i.confirmation),async ({token,requestId},i)=>{
  await changeCustomerPassword(token,i.current,i.password,requestId);
  const response = NextResponse.json({ passwordChanged: true });
  response.cookies.set(sessionCookies.customer, "", { ...cookieOptions, maxAge: 0 });
  return response;
});
