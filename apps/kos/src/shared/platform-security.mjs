// Synced from packages/shared-platform. Run packages/shared-platform/sync.py.
// Shared authentication policy. Token encodings remain explicit per adapter
// so existing sessions and password hashes remain readable.
import { Buffer } from "node:buffer";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const tokenPattern = /^[0-9a-f]{64}$/;
export const SESSION_SECONDS = 12 * 60 * 60;
export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;
export const ARGON2_COST = Object.freeze({ memoryCost: 65536, timeCost: 3, parallelism: 1 });
export const SESSION_COOKIE_OPTIONS = Object.freeze({
  httpOnly: true, secure: true, sameSite: "strict", path: "/",
});

export function opaqueToken(encoding) {
  if (encoding !== "hex" && encoding !== "base64url") throw new TypeError("Unsupported token encoding");
  return randomBytes(32).toString(encoding);
}

export const digest = (value) => createHash("sha256").update(value).digest("hex");

export function sameSecret(a, b) {
  return typeof a === "string" && typeof b === "string" &&
    tokenPattern.test(a) && tokenPattern.test(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// Use the same verification path for a missing account. Never authenticate
// against the dummy hash, and do not turn a hash/verification error into success.
export function createPasswordVerifier(hashPassword, verifyPassword) {
  let dummy;
  return async (stored, password) => {
    const target = stored ?? await (dummy ??= hashPassword(opaqueToken("hex")).catch(error => {
      dummy = undefined;
      throw error;
    }));
    const valid = await verifyPassword(target, password);
    return valid && stored != null;
  };
}
