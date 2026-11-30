import {createHmac} from 'node:crypto';
export function bookingToken(id,kind){
 const key=process.env.BOOKING_TOKEN_SECRET;if(!key||key.length<43)throw new Error('BOOKING_TOKEN_SECRET required');
 if(!['private','checkin'].includes(kind))throw new Error('Invalid token kind');
 return createHmac('sha256',key).update(kind+':'+id).digest('base64url');
}
