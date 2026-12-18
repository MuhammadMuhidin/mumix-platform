import pg from 'pg';
import argon2 from 'argon2';
import {ARGON2_COST} from '../src/shared/platform-security.mjs';
import {readFile} from 'node:fs/promises';
const username=process.argv[2]?.trim().toLowerCase();
const reset=process.argv[3]==='reset-password';
if(!username||username.length>120||!/^\S+@\S+\.\S+$/.test(username)||process.argv.length!==(reset?4:3))throw Error('Input admin tidak valid');
const password=(await readFile('/dev/stdin','utf8')).replace(/\r?\n$/,'');
if(password.length<15||password.length>128)throw Error('Password 15–128 karakter');
const url=new URL(process.env.MIGRATION_DATABASE_URL??'');if(url.username!=='laundry_migrator')throw Error('Gunakan koneksi operator');
const db=new pg.Client({connectionString:url.href});await db.connect();
try{await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(78162042)');
if(reset){const result=await db.query("UPDATE accounts SET password_hash=$2,must_change_password=false,temporary_password_expires_at=NULL,password_updated_at=clock_timestamp() WHERE username=$1 AND role='ADMIN' AND active RETURNING id",[username,await argon2.hash(password,{type:argon2.argon2id,...ARGON2_COST})]);if(result.rowCount!==1)throw Error('Admin aktif tidak ditemukan');await db.query('DELETE FROM sessions WHERE account_id=$1',[result.rows[0].id]);}
else if(!(await db.query("SELECT 1 FROM accounts WHERE role='ADMIN' LIMIT 1")).rowCount){await db.query("INSERT INTO accounts(role,username,password_hash,must_change_password) VALUES('ADMIN',$1,$2,false)",[username,await argon2.hash(password,{type:argon2.argon2id,...ARGON2_COST})]);}
await db.query('COMMIT');console.log('Admin tersedia.');}catch{await db.query('ROLLBACK');console.error('Operasi admin gagal.');process.exitCode=1;}finally{await db.end();}
