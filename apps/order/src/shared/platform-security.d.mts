// Synced from packages/shared-platform. Run packages/shared-platform/sync.py.
export const tokenPattern: RegExp;
export function opaqueToken(encoding: "hex" | "base64url"): string;
export function digest(value: string | Uint8Array): string;
export function sameSecret(a: string, b: string): boolean;
export function createPasswordVerifier(
  hashPassword: (password: string) => Promise<string>,
  verifyPassword: (hash: string, password: string) => Promise<boolean>,
): (stored: string | null, password: string) => Promise<boolean>;
