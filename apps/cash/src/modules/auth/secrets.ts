import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import argon2 from "argon2";
export const opaque = () => randomBytes(32).toString("hex");
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const tokenPattern = /^[0-9a-f]{64}$/;
export const sameSecret = (a: string, b: string) =>
  tokenPattern.test(a) &&
  tokenPattern.test(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const hashPassword = (s: string) =>
  argon2.hash(s, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
let dummy: Promise<string> | undefined;
export async function passwordMatches(hash: string | null, password: string) {
  const target = hash ?? (await (dummy ??= hashPassword(opaque())));
  return (await argon2.verify(target, password)) && hash !== null;
}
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
