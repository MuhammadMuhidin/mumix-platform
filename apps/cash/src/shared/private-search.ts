import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { config } from "./config";
import { tokenPattern } from "@/modules/auth/secrets";
import type { FinanceView } from "@/modules/finance/input";

export const searchCookie = (view: FinanceView) => "__Host-cash-search-" + view;
function key(token: string, view: FinanceView) {
  return createHmac("sha256", config().RATE_KEY).update("private-search:v1:" + view + ":" + token).digest();
}
export function sealSearch(q: string, token: string, view: FinanceView) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(token, view), iv, { authTagLength: 16 });
  const data = Buffer.concat([cipher.update(JSON.stringify({ q, expires: Date.now() + 1800000 }), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}
export function readSearch(value: string | undefined, token: string | undefined, view: FinanceView): string {
  if (!value || value.length > 2048 || !token || !tokenPattern.test(token)) return "";
  try {
    const raw = Buffer.from(value, "base64url");
    if (raw.length <= 28) return "";
    const cipher = createDecipheriv("aes-256-gcm", key(token, view), raw.subarray(0, 12), { authTagLength: 16 });
    cipher.setAuthTag(raw.subarray(12, 28));
    const decoded = JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString("utf8"));
    return typeof decoded.q === "string" && decoded.q.length <= 100 && decoded.expires > Date.now() ? decoded.q : "";
  } catch { return ""; }
}
