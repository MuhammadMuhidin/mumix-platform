import {readFile} from 'node:fs/promises';import {db,tx,audit} from '../src/server/db.mjs';import {hashPassword} from '../src/server/auth.mjs';
const resetFactor=process.argv[3]==='reset-totp';
const reset=process.argv[3]==='reset-password'||resetFactor;
if(process.argv.length>3&&(!reset||process.argv.length!==4))throw new Error('Operasi tidak valid');
if(reset){
 const url=new URL(process.env.MIGRATION_DATABASE_URL??'');
 if(url.username!=='booking_migrator')throw new Error('Gunakan koneksi operator');
 process.env.DATABASE_URL=url.href;
}
const username=process.argv[2]?.trim().toLowerCase();if(!username||username.length>150)throw new Error('Provide admin username; password via stdin');
const password=(await readFile('/dev/stdin','utf8')).replace(/\r?\n$/,'');if(password.length<15||password.length>128)throw new Error('Password 15–128 characters');
try{await tx(async c=>{await c.query('SELECT pg_advisory_xact_lock(78162042)');if(reset){
 const result=await c.query("UPDATE accounts SET password_hash=$2 WHERE username=$1 AND role='admin' AND active RETURNING id",[username,await hashPassword(password)]);
 if(result.rowCount!==1)throw new Error('Admin aktif tidak ditemukan');
 const id=result.rows[0].id;
 await c.query('DELETE FROM sessions WHERE account_id=$1',[id]);
 if(resetFactor){
  await c.query('DELETE FROM admin_totp WHERE account_id=$1',[id]);
  await c.query('DELETE FROM admin_totp_challenges WHERE account_id=$1',[id]);
 }
 await audit(c,null,id,resetFactor?'OPERATOR_RESET_TOTP':'OPERATOR_RESET_PASSWORD',id);
 return;
}if((await c.query("SELECT 1 FROM accounts WHERE role='admin' LIMIT 1")).rowCount){console.log('Admin Booking sudah tersedia; tidak direset.');return;}await c.query("INSERT INTO accounts(role,username,password_hash) VALUES('admin',$1,$2)",[username,await hashPassword(password)]);});if(reset)console.log(resetFactor?'Password dan TOTP admin berhasil direset.':'Password admin berhasil direset.');}catch{console.error('Operasi admin gagal. Periksa input dan status akun.');process.exitCode=1;}finally{await db().end();}
