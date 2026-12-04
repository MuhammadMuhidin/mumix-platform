import {Pool} from "pg";
import {readFile} from "node:fs/promises";
const url=new URL(process.env.MIGRATION_DATABASE_URL??"");
if(url.username!=="order_migrator")throw Error("Koneksi operator diperlukan");
const username=process.argv[2],subject=(await readFile("/dev/stdin","utf8")).trim();
if(!username||username.length>120||!subject||subject.length>255)throw Error("Admin dan subject diperlukan");
const pool=new Pool({connectionString:url.href});const c=await pool.connect();
async function bind(){try{await c.query("BEGIN");const a=(await c.query("SELECT id FROM accounts WHERE username=$1 AND role='ADMIN' AND tenant_id IS NULL AND active FOR UPDATE",[username])).rows[0];if(!a)throw Error("Admin tidak ditemukan");
const existing=(await c.query("SELECT issuer,subject FROM admin_sso_bindings WHERE account_id=$1",[a.id])).rows[0];if(existing&&(existing.issuer!=="https://auth.mumix.biz.id/realms/mumix-admin"||existing.subject!==subject))throw Error("Binding berbeda");if(existing||process.argv[3]==="--check"){await c.query("COMMIT");console.log("Binding terverifikasi.");return;}
await c.query("INSERT INTO admin_sso_bindings(account_id,issuer,subject) VALUES($1,'https://auth.mumix.biz.id/realms/mumix-admin',$2)",[a.id,subject]);
await c.query("UPDATE accounts SET must_change_password=false WHERE id=$1",[a.id]);
await c.query("DELETE FROM sessions WHERE account_id=$1",[a.id]);await c.query("INSERT INTO platform_audit(actor_id,action,resource_id) VALUES($1,'OPERATOR_BIND_ADMIN_SSO',$1)",[a.id]);await c.query("COMMIT");console.log("Binding dibuat; sesi lokal dicabut.");}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();await pool.end();}}
await bind();
