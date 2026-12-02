import {z} from 'zod';
import {tx,HttpError} from './db.mjs';
import {privateBooking} from './public.mjs';
const schema=z.object({bank:z.string().trim().min(2).max(80),accountNumber:z.string().trim().regex(/^[0-9]{5,34}$/),accountName:z.string().trim().min(2).max(150)}).strict();
export async function saveRefundDestination(raw,input){
 const parsed=schema.safeParse(input);if(!parsed.success)throw new HttpError(400,'Periksa nama bank, nomor rekening dan nama pemilik rekening');
 return tx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});if(b.snapshot.flowVersion===2)throw new HttpError(410,'Pengembalian dana ditangani langsung oleh pengelola.');const due=await c.query("SELECT 1 FROM refund_obligations WHERE tenant_id=$1 AND booking_id=$2 AND state='due'",[t.id,b.id]);if(!due.rowCount)throw new HttpError(409,'Tidak ada pengembalian dana yang menunggu');await c.query("UPDATE bookings SET snapshot=jsonb_set(snapshot,'{refundDestination}',$3::jsonb,true),updated_at=now() WHERE tenant_id=$1 AND id=$2",[t.id,b.id,JSON.stringify(parsed.data)]);return {ok:true};});
}
