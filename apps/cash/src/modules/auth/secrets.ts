import argon2 from "argon2";
import { createPasswordVerifier, digest, opaqueToken, sameSecret, tokenPattern } from "../../shared/platform-security.mjs";
export { digest, sameSecret, tokenPattern };
export const opaque = () => opaqueToken("hex");
export const hashPassword = (s: string) =>
  argon2.hash(s, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
export const passwordMatches = createPasswordVerifier(hashPassword, argon2.verify);
export const sessionCookies = {
  admin: "__Host-cash-admin-session",
  customer: "__Host-cash-customer-session",
} as const;
export type SessionArea = keyof typeof sessionCookies;
export const CSRF = "__Host-cash-csrf";
export const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/",
} as const;
