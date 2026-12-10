import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
const secret = () => randomBytes(32).toString("hex");
const vars = {
  POSTGRES_PASSWORD: secret(),
  MIGRATOR_PASSWORD: secret(),
  CONTROL_PASSWORD: secret(),
  TENANT_PASSWORD: secret(),
  PUBLIC_PASSWORD: secret(),
  MINIO_ROOT_USER: "root-" + secret().slice(0, 16),
  MINIO_ROOT_PASSWORD: secret(),
  STORAGE_ACCESS_KEY: "cash-" + secret().slice(0, 16),
  STORAGE_SECRET_KEY: secret(),
  RATE_KEY: secret(),
  SMTP_OUTBOX_KEY: secret(),
  STORAGE_BUCKET: "cash-private",
  PG_PORT: "55432",
  S3_PORT: "59000",
  APP_ORIGIN: "http://localhost:3000",
};
mkdirSync(".local", { recursive: true, mode: 0o700 });
writeFileSync(
  ".local/stack.env",
  Object.entries(vars)
    .map(([k, v]) => k + "=" + v)
    .join("\n") + "\n",
  { mode: 0o600, flag: "wx" },
);
