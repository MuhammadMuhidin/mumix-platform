import argon2 from "argon2";
import { createPasswordVerifier, digest, opaqueToken, sameSecret, tokenPattern, ARGON2_COST, SESSION_COOKIE_OPTIONS, SESSION_SECONDS, PASSWORD_MIN, PASSWORD_MAX } from "../../shared/platform-security.mjs";
export { digest, sameSecret, tokenPattern, SESSION_SECONDS, PASSWORD_MIN, PASSWORD_MAX };
export const opaque = () => opaqueToken("hex");
export const hashPassword = (s: string) =>
  argon2.hash(s, {
    type: argon2.argon2id,
    ...ARGON2_COST,
  });
export const passwordMatches = createPasswordVerifier(hashPassword, argon2.verify);
export const sessionCookies = {
  admin: "__Host-cash-admin-session",
  customer: "__Host-cash-customer-session",
} as const;
export type SessionArea = keyof typeof sessionCookies;
export const CSRF = "__Host-cash-csrf";
export const cookieOptions = SESSION_COOKIE_OPTIONS;
