"use client";
import { createContext, useContext, type ReactNode } from "react";

const Scope = createContext<string | null>(null);
export function FinanceAttemptScope({ scope, children }: { scope: string; children: ReactNode }) {
  return <Scope.Provider value={scope}>{children}</Scope.Provider>;
}
export const useFinanceScope = () => useContext(Scope);

export type Attempt = { slot: string; key: string };
export async function reserveAttempt(scope: string | null, path: string, payload: Record<string, unknown>): Promise<Attempt> {
  if (!scope) throw new Error("Identitas kas belum tersedia. Muat ulang halaman.");
  const canonical = Object.fromEntries(Object.keys(payload).sort().map((key) => {
    const value = payload[key];
    return [key, key === "invoiceIds" && Array.isArray(value) ? [...value].sort() : typeof value === "string" ? value.trim() : value];
  }));
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([scope, path, canonical])));
  const hash = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const slot = "cash:attempt:v1:" + hash;
  // No raw financial inputs, passwords or session tokens are stored.
  // sessionStorage survives reload within this tab. Failure to persist must
  // prevent a new money-changing request rather than risk a duplicate.
  const prior = sessionStorage.getItem(slot);
  const key = prior ?? crypto.randomUUID();
  if (!/^[0-9a-f-]{36}$/.test(key)) throw new Error("Identitas percobaan rusak. Hubungi admin.");
  sessionStorage.setItem(slot, key);
  return { slot, key };
}

export function clearAttempt(attempt: Attempt) {
  if (sessionStorage.getItem(attempt.slot) === attempt.key) sessionStorage.removeItem(attempt.slot);
}
