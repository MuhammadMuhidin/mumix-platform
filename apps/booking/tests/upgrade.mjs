import assert from 'node:assert/strict';
import pg from 'pg';
import {apply,migrations} from '../scripts/migration-chain.mjs';

const url=new URL(process.env.MIGRATION_DATABASE_URL);
assert.equal(process.env.BOOKING_TEST_ONLY,'1');
assert.match(url.pathname,/^\/booking_test_[a-f0-9]{12}_legacy$/);
assert.equal(url.username,'booking_migrator');
const db=new pg.Client({connectionString:url.href});
await db.connect();
try{
 assert.equal((await db.query("SELECT to_regclass('public.schema_migrations') AS history")).rows[0].history,null);
 await db.query(`GRANT USAGE ON SCHEMA public TO booking_runtime;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO booking_runtime;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO booking_runtime`);
 const files=await migrations();
 assert.equal(files[16].name,'0017_tenant_business_rls.sql');
 const legacy=files.slice(0,17);
 await apply(db,legacy);
 await db.query("INSERT INTO tenants(name,slug) VALUES('Preserved tenant','upgrade-fixture')");
 // A changed historical checksum must fail before applying any new file.
 await assert.rejects(apply(db,[{...files[0],sha:'0'.repeat(64)},...files.slice(1)]),/checksum/);
 await assert.rejects(apply(db,[...legacy,{...files[17],sql:files[17].sql+'; SELECT 1/0;'}]),{code:'22012'});
 assert.deepEqual((await db.query(`SELECT count(*)::int AS applied,
   has_table_privilege('booking_runtime','public.bookings','SELECT') AS legacy
   FROM schema_migrations`)).rows,[{applied:17,legacy:true}]);
}finally{await db.end();}
