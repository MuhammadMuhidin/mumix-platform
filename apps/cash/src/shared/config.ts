import { z } from "zod";

const origin = z.url().refine((s) => {
  const u = new URL(s);
  return (
    s === u.origin &&
    (u.protocol === "https:" ||
      (u.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(u.hostname)))
  );
}, "APP_ORIGIN memerlukan HTTPS atau loopback lokal");
const database = (role: string) =>
  z.url().refine((s) => {
    const u = new URL(s);
    return (
      ["postgres:", "postgresql:"].includes(u.protocol) &&
      u.username === role &&
      !!u.password &&
      !u.search &&
      !u.hash
    );
  }, "URL database runtime salah");
const schema = z.object({
  APP_ORIGIN: origin,
  CONTROL_DATABASE_URL: database("cash_control"),
  TENANT_DATABASE_URL: database("cash_tenant"),
  PUBLIC_DATABASE_URL: database("cash_public"),
  RATE_KEY: z.string().regex(/^[a-f0-9]{64}$/),
  STORAGE_ENDPOINT: z.url().refine((s) => {
    const u = new URL(s);
    return ["http:", "https:"].includes(u.protocol) && s === u.origin;
  }),
  CLAMAV_HOST: z.string().min(1).optional(),
  CLAMAV_PORT: z.coerce.number().int().positive().max(65535).default(3310),
  STORAGE_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{2,62}$/),
  STORAGE_ACCESS_KEY: z.string().min(8),
  STORAGE_SECRET_KEY: z.string().min(32),
  WHATSAPP_NUMBER: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z
      .string()
      .regex(/^[1-9][0-9]{7,14}$/)
      .optional(),
  ),
  TRUST_PROXY_IP: z.enum(["yes", "no"]).default("no"),
});
let cached: z.infer<typeof schema> | undefined;
export function config() {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success)
      throw new Error(
        "Konfigurasi tidak valid: " +
          parsed.error.issues.map((i) => i.path.join(".")).join(", "),
      );
    cached = parsed.data;
  }
  return cached;
}
