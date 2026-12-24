import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {HttpError} from './db.mjs';
export {z,randomUUID};
export const id=z.uuid();
export const name=z.string().trim().min(1).max(150);
export const note=z.string().trim().min(1).max(500);
export const money=z.number().int().min(1).max(1_000_000_000_000);
export const method=z.enum(['cash','bank','qris']);
export const date=z.iso.date();
export function parse(schema,raw){
 const result=schema.safeParse(raw);
 if(!result.success)throw new HttpError(400,'Data tidak valid.');
 return result.data;
}
export async function one(c,sql,params){
 const row=(await c.query(sql,params)).rows[0];
 if(!row)throw new HttpError(404,'Tidak tersedia.');
 return row;
}
export function rule(fn){
 try{return fn();}catch(e){if(e instanceof Error&&/^[A-Z_]+$/.test(e.message))throw new HttpError(409,'Perubahan bertentangan dengan keadaan saat ini.');throw e;}
}
