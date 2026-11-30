import {Pool} from "pg";
import argon2 from "argon2";
const username=process.argv[2]?.trim().toLowerCase();
let password="";
for await(const chunk of process.stdin)password+=chunk;
if(!username||!/^[a-z0-9][a-z0-9._@-]{2,119}$/.test(username)||password.length<15||password.length>128||password===username||!process.env.MIGRATION_DATABASE_URL){
 console.error("Input admin tidak valid.");process.exit(1);
}
const hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3,parallelism:1});
const pool=new Pool({connectionString:process.env.MIGRATION_DATABASE_URL});
try{
 const result=await pool.query("INSERT INTO accounts(username,password_hash,role,must_change_password) VALUES($1,$2,'ADMIN',false) ON CONFLICT DO NOTHING RETURNING id",[username,hash]);
 if(result.rowCount!==1)throw Error();
 console.log("Admin dibuat.");
}catch{console.error("Bootstrap ditolak; pastikan username belum digunakan dan admin belum tersedia.");process.exitCode=1;}
finally{await pool.end();}
