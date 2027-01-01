import {readdir,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {migrationBody} from '../src/shared/platform-migration.mjs';

export async function migrations(){
 const dir=new URL('../db/migrations/',import.meta.url);
 const names=(await readdir(dir)).filter(n=>n.endsWith('.sql')).sort();
 if(!names.length)throw Error('Empty migration history');
 return Promise.all(names.map(async(name,index)=>{
  if(!name.startsWith(String(index+1).padStart(4,'0')+'_'))throw Error('Migration sequence mismatch: '+name);
  const sql=await readFile(new URL(name,dir),'utf8');
  return {name,sql,sha:createHash('sha256').update(sql).digest('hex')};
 }));
}

export async function apply(db,files){
 await db.query('SELECT pg_advisory_lock(78162041)');
 try{
  await db.query('CREATE TABLE IF NOT EXISTS public.schema_migrations (name text PRIMARY KEY, sha text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  const history=(await db.query('SELECT name,sha FROM public.schema_migrations ORDER BY name COLLATE "C"')).rows;
  for(const [index,row] of history.entries()){
   if(files[index]?.name!==row.name||files[index].sha!==row.sha)throw Error('Migration checksum or history mismatch: '+row.name);
  }
  await db.query('REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.schema_migrations FROM booking_runtime');
  for(const {sql,name,sha} of files.slice(history.length)){
   await db.query('BEGIN');
   try{
    await db.query(migrationBody(name,sql,sha));
    await db.query('INSERT INTO public.schema_migrations(name,sha) VALUES($1,$2)',[name,sha]);
    await db.query('COMMIT');
   }catch(error){await db.query('ROLLBACK');throw error;}
  }
 }finally{await db.query('SELECT pg_advisory_unlock(78162041)');}
}
