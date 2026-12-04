import {Pool} from "pg";
import argon2 from "argon2";
const resetFactor=process.argv[3]==="reset-totp";
const reset=process.argv[3]==="reset-password"||resetFactor;
if(process.argv.length>3&&(!reset||process.argv.length!==4))throw Error("Operasi tidak valid.");
const username=process.argv[2]?.trim().toLowerCase();
let password="";
for await(const chunk of process.stdin)password+=chunk;
if(!username||!/^[a-z0-9][a-z0-9._@-]{2,119}$/.test(username)||password.length<15||password.length>128||password===username||!process.env.MIGRATION_DATABASE_URL){
 console.error("Input admin tidak valid.");process.exit(1);
}
const hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3,parallelism:1});
const pool=new Pool({connectionString:process.env.MIGRATION_DATABASE_URL});
try{
 if(reset){
  const c=await pool.connect();
  try{
   await c.query("BEGIN");
   const result=await c.query("UPDATE accounts SET password_hash=$2,must_change_password=false WHERE username=$1 AND role='ADMIN' AND active RETURNING id",[username,hash]);
   if(result.rowCount!==1)throw Error();
   const id=result.rows[0].id;
   await c.query("DELETE FROM sessions WHERE account_id=$1",[id]);
   if(resetFactor){await c.query("DELETE FROM admin_totp WHERE account_id=$1",[id]);await c.query("DELETE FROM admin_totp_challenges WHERE account_id=$1",[id]);}
   await c.query("INSERT INTO platform_audit(actor_id,action,resource_id) VALUES($1,$2,$1)",[id,resetFactor?"OPERATOR_RESET_TOTP":"OPERATOR_RESET_PASSWORD"]);
   await c.query("COMMIT");
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
  console.log(resetFactor?"Password dan TOTP admin berhasil direset.":"Password admin berhasil direset.");
 }else{
 const result=await pool.query("INSERT INTO accounts(username,password_hash,role,must_change_password) VALUES($1,$2,'ADMIN',false) ON CONFLICT DO NOTHING RETURNING id",[username,hash]);
 if(result.rowCount!==1)throw Error();
 console.log("Admin dibuat.");
 }
}catch{console.error("Operasi admin ditolak; periksa input dan status akun.");process.exitCode=1;}
finally{await pool.end();}
