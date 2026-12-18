import pg from 'pg';
import {apply,migrations} from './migration-chain.mjs';

const credentials=new Set();
const target=new URL(process.env.MIGRATION_DATABASE_URL);
async function connect(boundary){
 const key=boundary==='migrator'?'MIGRATION':boundary.toUpperCase();
 const url=new URL(process.env[key+'_DATABASE_URL']);
 const role='booking_'+boundary;
 const password=decodeURIComponent(url.password);
 if(url.protocol!=='postgresql:'||url.username!==role||!password||credentials.has(password)||
    url.host!==target.host||url.pathname!==target.pathname||url.search||url.hash||url.pathname.length<2){
  throw Error('Invalid Booking database configuration for '+role);
 }
 credentials.add(password);
 const db=new pg.Client({connectionString:url.href,connectionTimeoutMillis:10000});
 await db.connect();
 try{
  const {rows:[r]}=await db.query(`SELECT current_user AS identity,current_database() AS database,
   NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR
   EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid)) AS safe
   FROM pg_roles r WHERE rolname=current_user`);
  if(!r?.safe||r.identity!==role||r.database!==decodeURIComponent(target.pathname.slice(1)))throw Error('Unsafe Booking login: '+role);
  return db;
 }catch(error){await db.end();throw error;}
}

// Validate every new login before any migration revokes the old grants.
for(const role of ['control','tenant','public'])await (await connect(role)).end();
const db=await connect('migrator');
try{await apply(db,await migrations());}finally{await db.end();}
