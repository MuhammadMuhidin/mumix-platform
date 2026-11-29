import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { hashPassword, opaque } from "../src/modules/auth/secrets";
export const uid = randomUUID;
export const label = () => randomUUID().slice(0, 12);
export function operator() {
  const url = new URL(process.env.TEST_DATABASE_URL ?? "");
  if (
    process.env.TEST_FIXTURES !== "synthetic-local" ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.username !== "cash_migrator"
  )
    throw Error("Fixture hanya untuk database lokal terisolasi.");
  return new Pool({ connectionString: url.href, max: 2 });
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
