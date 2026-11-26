import { config } from "@/shared/config";
import { db } from "@/shared/db";
export async function GET() {
  try {
    const c = config();
    await Promise.all(
      (["control", "tenant", "public"] as const).map(async (boundary) => {
        const [role] = await db(boundary).$queryRaw<
          { safe: boolean }[]
        >`SELECT (rolname=${"cash_" + boundary} AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT pg_has_role(current_user,'cash_migrator','MEMBER')) AS safe FROM pg_roles WHERE rolname=current_user`;
        if (!role?.safe) throw Error();
      }),
    );
    const ready = await fetch(
      new URL("/minio/health/ready", c.STORAGE_ENDPOINT),
      { cache: "no-store", signal: AbortSignal.timeout(3000) },
    );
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
