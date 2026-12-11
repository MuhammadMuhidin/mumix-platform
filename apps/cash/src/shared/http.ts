import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { CSRF, sessionCookies, sameSecret } from "@/modules/auth/secrets";
import { config } from "./config";
import { Fault, conflict, denied, missing } from "./errors";
class CsrfMismatch extends Fault {
  constructor() { super(403, "Verifikasi keamanan berubah. Coba kembali."); }
}
export type RequestContext = {
  token: string | undefined;
  requestId: string;
  req: NextRequest;
};
export function endpoint(fn: (ctx: RequestContext) => Promise<unknown>) {
  return async (req: NextRequest) => {
    const requestId = randomUUID();
    const start = Date.now();
    let response: NextResponse;
    try {
      const path = req.nextUrl.pathname;
      const area = path.startsWith("/api/admin/") || path === "/api/auth/change-password" ? "admin" :
        path.startsWith("/api/customer/") || path === "/api/auth/customer-password" ? "customer" : null;
      const value = await fn({
        req,
        requestId,
        token: area ? req.cookies.get(sessionCookies[area])?.value : undefined,
      });
      response =
        value instanceof NextResponse ? value : NextResponse.json(value);
    } catch (e) {
      let f =
        e instanceof Fault ? e : new Fault(500, "Permintaan gagal diproses.");
      if (e instanceof z.ZodError) f = new Fault(400, "Data tidak valid.");
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === "P2002" || e.code === "P2034") f = conflict();
        if (e.code === "P2025") f = missing();
      }
      response = NextResponse.json(
        { error: f.message, requestId },
        { status: f.status },
      );
      if (e instanceof CsrfMismatch) response.headers.set("X-Cash-CSRF", "retry");
    }
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Request-Id", requestId);
    console.info(
      JSON.stringify({
        event: req.nextUrl.pathname === "/api/auth/login" ? "login" : "request",
        requestId,
        status: response.status,
        method: req.method,
        ms: Date.now() - start,
      }),
    );
    return response;
  };
}
export function mutation<S extends z.ZodType>(
  schema: S,
  fn: (ctx: RequestContext, input: z.output<S>) => Promise<unknown>,
) {
  return endpoint(async (ctx) => {
    const { req } = ctx;
    verifyOrigin(req);
    if (
      req.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
    )
      throw new Fault(415, "Kirim JSON.");
    const bytes = await boundedBody(req, 8192);
    let input: unknown;
    try {
      input = JSON.parse(bytes.toString("utf8"));
    } catch {
      throw new Fault(400, "Data tidak valid.");
    }
    return fn(ctx, schema.parse(input));
  });
}

export function verifyOrigin(req: NextRequest) {
  const csrf = req.cookies.get(CSRF)?.value ?? "";
  if (req.headers.get("origin") !== config().APP_ORIGIN) throw denied();
  if (!sameSecret(csrf, req.headers.get("x-csrf-token") ?? "")) throw new CsrfMismatch();
}
export async function boundedBody(req: NextRequest, maximum: number) {
  const reader = req.body?.getReader();
  if (!reader) throw new Fault(400, "Data tidak valid.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maximum) {
      await reader.cancel();
      throw new Fault(413, "Data terlalu besar.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
