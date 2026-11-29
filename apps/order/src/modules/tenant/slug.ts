const reserved = new Set(["admin", "api", "login", "logout", "dashboard", "owner", "cashier", "order", "orders", "health", "healthz", "assets", "static", "robots", "sitemap", "favicon", "settings", "receipt", "receipts", "t", "www", "auth", "register", "public", "member", "support", "help"]);
export function validSlug(value: string): boolean {
  return value.length >= 3 && value.length <= 63 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && !reserved.has(value);
}
