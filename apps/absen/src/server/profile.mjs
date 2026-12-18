import {tenantTask,once,audit} from './db.mjs';
import {z,id,parse,one} from './input.mjs';
export async function saveProfile(raw,input){
 const x=parse(z.strictObject({key:id,name:z.string().trim().min(1).max(160),address:z.string().trim().max(500),contact:z.string().trim().regex(/^(?:[0-9]{8,15})?$/),timezone:z.enum(['Asia/Jakarta','Asia/Pontianak','Asia/Makassar','Asia/Jayapura'])}),input);
 return tenantTask(raw,{write:true,owner:true},(c,a)=>once(c,a,'profile',x.key,x,async()=>{
  const r=await one(c,'UPDATE outlets SET name=$2,address=$3,contact=$4,timezone=$5 WHERE id=$1 RETURNING id',[a.tenant_id,x.name,x.address,x.contact,x.timezone]);
  await audit(c,a,'profile_saved',r.id);return {id:r.id};
 }));
}
