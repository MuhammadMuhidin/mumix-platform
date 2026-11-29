import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { config } from "./config";
import { db } from "./db";
import { Fault } from "./errors";
export function clientAddress(headers: Headers) {
  const ip = headers.get("x-real-ip") ?? "";
  return config().TRUST_PROXY_IP === "yes" && isIP(ip) ? ip : "shared";
}
export async function limit(
  boundary: "control" | "public",
  scope: string,
  value: string,
  max: number,
  seconds: number,
) {
  const key = createHmac("sha256", config().RATE_KEY)
    .update(scope + "|" + value)
    .digest("hex");
  const [row] = await db(boundary).$queryRaw<
    { ok: boolean }[]
  >`SELECT consume_limit(${key},${max}::int,${seconds}::int) AS ok`;
  if (!row.ok)
    throw new Fault(429, "Terlalu banyak permintaan. Coba lagi nanti.");
}
