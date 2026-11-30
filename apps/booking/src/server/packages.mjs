import {db} from './db.mjs';
export async function publicPackages(){
 return (await db().query('SELECT id,name,description,price,duration_days,regular_price,featured FROM packages WHERE active ORDER BY duration_days,price,id LIMIT 500')).rows;
}
