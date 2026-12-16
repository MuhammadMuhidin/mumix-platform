import {db} from './db.mjs';
let started=false;
export function startRentWorker(){
 if(started)return;started=true;
 async function tick(){let delay=60000;try{const r=await db('control').query('SELECT issue_due_rent() AS generated');if(Number(r.rows[0]?.generated)>0)delay=1000;}catch{console.error('[kos] Penerbitan tagihan otomatis gagal.');}setTimeout(tick,delay).unref();}
 setTimeout(tick,0).unref();
}
