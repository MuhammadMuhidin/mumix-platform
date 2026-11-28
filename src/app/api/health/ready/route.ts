import { createConnection } from "node:net";
import { config } from "@/shared/config";
import { db } from "@/shared/db";
function scannerReady(host: string, port: number) {
  return new Promise<void>((resolve, reject) => {
    const socket = createConnection({ host, port });
    const timer = setTimeout(() => socket.destroy(new Error("timeout")), 3000);
    let reply = "";
    socket.on("connect", () => socket.write("zPING\0"));
    socket.on("error", reject);
    socket.on("close", () => {
      clearTimeout(timer);
      reject(new Error("closed"));
    });
    socket.on("data", (part: Buffer) => {
      reply += part.toString("ascii");
      if (reply === "PONG\0") resolve();
      if (reply.includes("\0") || reply.length > 8) socket.destroy();
    });
  });
}

export async function GET() {
  try {
    const c = config();
    await Promise.all(
      (["control", "tenant", "public"] as const).map(async (boundary) => {
        const [role] = await db(boundary).$queryRaw<
          { safe: boolean }[]
        >`SELECT (rolname=${"cash_" + boundary} AND to_regclass('public.public_entries') IS NOT NULL
          AND EXISTS (SELECT FROM pg_catalog.pg_attribute WHERE attrelid=to_regclass('public.invoices')
            AND attname='voided_at' AND NOT attisdropped) AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT pg_has_role(current_user,'cash_migrator','MEMBER')) AS safe FROM pg_roles WHERE rolname=current_user`;
        if (!role?.safe) throw Error();
      }),
    );
    if (!c.CLAMD_HOST) throw Error();
    const [ready] = await Promise.all([fetch(
      new URL("/minio/health/ready", c.STORAGE_ENDPOINT),
      { cache: "no-store", signal: AbortSignal.timeout(3000) },
    ), scannerReady(c.CLAMD_HOST, c.CLAMD_PORT)]);
    if (!ready.ok) throw Error();
    return Response.json(
      { status: "ok" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
