import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { digest, hashPassword, opaque } from "../src/modules/auth/secrets";
async function run() {
  const [command, address] = process.argv.slice(2);
  const email = z.email().max(254).parse(address).toLowerCase();
  if (!["bootstrap", "reset", "reset-password"].includes(command))
    throw Error("Gunakan bootstrap, reset atau reset-password.");
  const url = new URL(process.env.MIGRATION_DATABASE_URL ?? "");
  if (url.username !== "cash_migrator")
    throw Error("Gunakan koneksi operator.");
  let hash: string | null = null;
  if (command !== "reset") {
    if (process.stdin.isTTY)
      throw Error("Baca password secara tersembunyi melalui stdin.");
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(chunk);
      if (Buffer.concat(chunks).length > 1024)
        throw Error("Password terlalu panjang.");
    }
    hash = await hashPassword(
      z
        .string()
        .min(15)
        .max(128)
        .parse(
          Buffer.concat(chunks)
            .toString()
            .replace(/\r?\n$/, ""),
        ),
    );
  }
  const pool = new Pool({ connectionString: url.href });
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(751069)");
    let id: string;
    let code: string | undefined;
    if (command === "bootstrap") {
      if (
        (await c.query("SELECT FROM accounts WHERE role='ADMIN' LIMIT 1"))
          .rowCount
      )
        throw Error("Admin sudah tersedia.");
      id = (
        await c.query(
          "INSERT INTO accounts(email,role,password_hash) VALUES($1,'ADMIN',$2) RETURNING id",
          [email, hash],
        )
      ).rows[0].id;
    } else {
      const found = await c.query(
        "SELECT id FROM accounts WHERE email=$1 AND role='ADMIN' AND status='ACTIVE' FOR UPDATE",
        [email],
      );
      if (!found.rowCount) throw Error("Admin tidak tersedia.");
      id = found.rows[0].id;
      await c.query("UPDATE accounts SET password_hash=$2 WHERE id=$1", [id, hash]);
      await c.query(
        "UPDATE sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND revoked_at IS NULL",
        [id],
      );
      if (command === "reset-password") {
        await c.query("DELETE FROM credentials WHERE user_id=$1", [id]);
      } else {
        code = opaque();
        await c.query(
        "INSERT INTO credentials(user_id,token_hash,expires_at) VALUES($1,$2,clock_timestamp()+interval '30 minutes') ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at",
        [id, digest(code)],
        );
      }
    }
    await c.query(
      "INSERT INTO platform_audit_events(actor_id,action,resource_id,request_id) VALUES($1,$2,$1,$3)",
      [id, "OPERATOR_" + command.toUpperCase(), randomUUID()],
    );
    await c.query("COMMIT");
    console.log(code ?? (command === "bootstrap" ? "Admin dibuat." : "Password admin berhasil direset."));
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}
run().catch(() => {
  console.error(
    "Operasi admin gagal. Periksa input, hak operator, dan keadaan akun.",
  );
  process.exitCode = 1;
});
