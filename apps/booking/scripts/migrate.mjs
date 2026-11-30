import pg from 'pg';import {readdir,readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
if(!process.env.MIGRATION_DATABASE_URL)throw new Error('MIGRATION_DATABASE_URL required');
const db=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL});await db.connect();
try{await db.query('SELECT pg_advisory_lock(78162041)');await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, sha text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');await db.query(`DO $booking$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='booking_runtime') THEN
  REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.schema_migrations FROM booking_runtime;
 END IF;
END;
$booking$;`);const dir=new URL('../db/migrations/',import.meta.url);for(const name of (await readdir(dir)).filter(n=>/^\d{4}_.+\.sql$/.test(n)).sort()){const sql=await readFile(new URL(name,dir),'utf8'),sha=createHash('sha256').update(sql).digest('hex');const prior=(await db.query('SELECT sha FROM schema_migrations WHERE name=$1',[name])).rows[0];if(prior){if(prior.sha!==sha)throw new Error('Migration checksum mismatch: '+name);continue;}await db.query('BEGIN');try{await db.query(sql);await db.query('INSERT INTO schema_migrations(name,sha) VALUES($1,$2)',[name,sha]);await db.query('COMMIT');}catch(e){await db.query('ROLLBACK');throw e;}}}finally{await db.end();}
