// Run only as migrator on the private operator container. No email auto-linking.
import {readFile} from 'node:fs/promises';
import {db,tx,audit} from '../src/server/db.mjs';
const url=new URL(process.env.MIGRATION_DATABASE_URL??'');if(url.username!=='booking_migrator')throw Error('Koneksi operator diperlukan');process.env.DATABASE_URL=url.href;
const username=process.argv[2];const subject=(await readFile('/dev/stdin','utf8')).trim();
if(!username||username.length>150||!subject||subject.length>255)throw Error('Admin dan subject diperlukan');
try{await tx(async c=>{const a=(await c.query("SELECT id FROM accounts WHERE username=$1 AND role='admin' AND tenant_id IS NULL AND active FOR UPDATE",[username])).rows[0];if(!a)throw Error('Admin tidak ditemukan');await c.query("INSERT INTO admin_sso_bindings(account_id,issuer,subject) VALUES($1,'https://auth.mumix.biz.id/realms/mumix-admin',$2)",[a.id,subject]);await c.query('UPDATE accounts SET must_change_password=false,temporary_password_expires_at=NULL WHERE id=$1',[a.id]);await c.query('DELETE FROM sessions WHERE account_id=$1',[a.id]);await audit(c,null,a.id,'OPERATOR_BIND_ADMIN_SSO',a.id);});console.log('Binding dibuat; sesi lokal dicabut.');}finally{await db().end();}
