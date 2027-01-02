import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { hashPassword, opaque } from "../src/modules/auth/secrets";
import { openToken } from '../src/shared/password-email/index.mjs';
export const uid = randomUUID;
export const label = () => randomUUID().slice(0, 12);
function localPool(variable: 'TEST_DATABASE_URL' | 'CONTROL_DATABASE_URL', username: string) {
  const url = new URL(process.env[variable] ?? "");
  if (
    process.env.TEST_FIXTURES !== "synthetic-local" ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.username !== username
  )
    throw Error("Fixture hanya untuk database lokal terisolasi.");
  return new Pool({ connectionString: url.href, max: 2 });
}
export const operator = () => localPool('TEST_DATABASE_URL', 'cash_migrator');
export const control = () => localPool('CONTROL_DATABASE_URL', 'cash_control');
export function configureSignupTestSmtp() {
  if (process.env.TEST_FIXTURES !== "synthetic-local") throw Error("SMTP fixture hanya untuk pengujian sintetis.");
  const values = {
    SMTP_HOST: "smtp.example.test",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_REQUIRE_TLS: "true",
    SMTP_USER: "sender@example.test",
    SMTP_FROM_EMAIL: "sender@example.test",
    SMTP_PASSWORD: "synthetic-only",
  };
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}
export async function syntheticAdmin() {
  const pool = operator();
  const email = "admin-" + label() + "@example.invalid";
  const password = opaque();
  try {
    await pool.query(
      "INSERT INTO accounts(email,role,password_hash) VALUES($1,'ADMIN',$2)",
      [email, await hashPassword(password)],
    );
  } finally {
    await pool.end();
  }
  return { email, password };
}

export async function customerPasswordToken(email: string, purpose: 'setup' | 'reset' | 'email-change') {
  const pool = control();
  try {
    const { rows: [row] } = await pool.query<{ id: string; account_id: string; expires_at: Date; payload: string }>(`
      SELECT t.id,t.account_id,t.expires_at,o.payload FROM customer_password_tokens t
      JOIN customer_password_outbox o ON o.id=t.id JOIN accounts a ON a.id=t.account_id
      WHERE COALESCE(t.target_email,a.email)=$1 AND t.purpose=$2 AND t.consumed_at IS NULL AND t.revoked_at IS NULL
      ORDER BY t.issued_at DESC LIMIT 1`, [email, purpose]);
    const key = process.env.SMTP_OUTBOX_KEY;
    if (!row || !key) throw Error('Antrean email sintetis belum tersedia.');
    return openToken(row.payload, key, { product: 'cash', purpose, email,
      jobId: row.id, accountId: row.account_id, expiresAt: row.expires_at });
  } finally {
    await pool.end();
  }
}
