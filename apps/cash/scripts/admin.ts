import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { hashPassword } from "../src/modules/auth/secrets";
async function run() {
  const [command, address] = process.argv.slice(2);
  const email = z.email().max(254).parse(address).toLowerCase();
  if (!["bootstrap", "reset", "reset-password","reset-totp"].includes(command))
    throw Error("Gunakan bootstrap, reset atau reset-password.");
  const url = new URL(process.env.MIGRATION_DATABASE_URL ?? "");
  if (url.username !== "cash_migrator")
    throw Error("Gunakan koneksi operator.");
  let hash: string;
  {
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
      await c.query("UPDATE accounts SET password_hash=$2,must_change_password=false,temporary_password_expires_at=NULL WHERE id=$1", [id, hash]);
      await c.query(
        "UPDATE sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND revoked_at IS NULL",
        [id],
      );
      await c.query("DELETE FROM credentials WHERE user_id=$1", [id]);
      if(command==="reset-totp"){await c.query("DELETE FROM admin_totp WHERE account_id=$1",[id]);await c.query("DELETE FROM admin_totp_challenges WHERE account_id=$1",[id]);}
    }
    await c.query(
      "INSERT INTO platform_audit_events(actor_id,action,resource_id,request_id) VALUES($1,$2,$1,$3)",
      [id, "OPERATOR_" + command.toUpperCase().replaceAll("-","_"), randomUUID()],
    );
    await c.query("COMMIT");
    console.log(command === "bootstrap" ? "Admin dibuat." : command==="reset-totp"?"Password dan TOTP admin berhasil direset.":"Password admin berhasil direset.");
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
