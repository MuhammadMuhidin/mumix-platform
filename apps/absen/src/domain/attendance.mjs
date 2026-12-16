import {createHmac,timingSafeEqual} from 'node:crypto';
const MINUTE=60000,DAY=86400000;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const fail=code=>{throw new Error(code);};
const offsets={'Asia/Jakarta':420,'Asia/Pontianak':420,'Asia/Makassar':480,'Asia/Jayapura':540};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function shiftWindow(day,timezone,startMinute,endMinute){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Object.hasOwn(offsets,timezone)||!integer(startMinute,0,1439)||!integer(endMinute,1,2879)||endMinute<=startMinute||endMinute-startMinute>1440)fail('INVALID_SHIFT');
 const d=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==day)fail('INVALID_SHIFT');
 const midnight=+d-offsets[timezone]*MINUTE;
 return {start:midnight+startMinute*MINUTE,end:midnight+endMinute*MINUTE};
}
export function attendance(window,checkIn,checkOut){
 if(!window||!integer(window.start,0,8_640_000_000_000_000)||!integer(window.end,window.start+1,window.start+DAY)||!integer(checkIn,0,8_640_000_000_000_000)||checkOut!==null&&!integer(checkOut,checkIn,8_640_000_000_000_000))fail('INVALID_ATTENDANCE');
 return {lateMinutes:Math.ceil(Math.max(0,checkIn-window.start)/MINUTE),workedMinutes:checkOut===null?null:Math.floor((checkOut-checkIn)/MINUTE),overtimeMinutes:checkOut===null?null:Math.floor(Math.max(0,checkOut-Math.max(window.end,checkIn))/MINUTE)};
}
const latitude=v=>typeof v==='number'&&Number.isFinite(v)&&v>=-90&&v<=90;
const longitude=v=>typeof v==='number'&&Number.isFinite(v)&&v>=-180&&v<=180;
export function verifyLocation(site,fix,now){
 if(!site||!fix||!latitude(site.lat)||!longitude(site.lon)||!integer(site.radiusMeters,10,1000)||!latitude(fix.lat)||!longitude(fix.lon)||typeof fix.accuracy!=='number'||!Number.isFinite(fix.accuracy)||fix.accuracy<=0||fix.accuracy>site.radiusMeters||!integer(now,0,8_640_000_000_000_000)||!integer(fix.capturedAt,Math.max(0,now-30000),now))return false;
 const rad=x=>x*Math.PI/180;
 const a=Math.sin(rad(fix.lat-site.lat)/2)**2+Math.cos(rad(site.lat))*Math.cos(rad(fix.lat))*Math.sin(rad(fix.lon-site.lon)/2)**2;
 const distance=6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));
 return distance+fix.accuracy<=site.radiusMeters;
}
const SLOT=30000;
const validSecret=secret=>Buffer.isBuffer(secret)&&secret.length>=32;
function signature(secret,tenantId,slot){
 return createHmac('sha256',secret).update('absen:location:'+tenantId+':'+slot).digest('hex');
}
export function issueQr(secret,tenantId,now){
 if(!validSecret(secret)||typeof tenantId!=='string'||!uuid.test(tenantId)||!integer(now,0,8_640_000_000_000_000))fail('INVALID_QR');
 const slot=Math.floor(now/SLOT);
 return slot+'.'+signature(secret,tenantId,slot);
}
export function verifyQr(secret,tenantId,token,now){
 if(!validSecret(secret)||typeof tenantId!=='string'||!uuid.test(tenantId)||typeof token!=='string'||!/^\d{1,12}\.[a-f0-9]{64}$/.test(token)||!integer(now,0,8_640_000_000_000_000))return false;
 const [s,mac]=token.split('.'),slot=Number(s);
 if(slot!==Math.floor(now/SLOT)||String(slot)!==s)return false;
 return timingSafeEqual(Buffer.from(mac,'hex'),Buffer.from(signature(secret,tenantId,slot),'hex'));
}

// Call under the tenant/assignment lock after validating the session, QR and GPS.
export function recordEvent(current,event,now){
 if(!current||!['in','out'].includes(event)||!integer(now,0,8_640_000_000_000_000))fail('INVALID_ATTENDANCE');
 const {window,checkIn,checkOut,approvedAbsence}=current;
 if(approvedAbsence===true)fail('APPROVED_ABSENCE');
 if(event==='in'){
  if(checkIn!==null||checkOut!==null)fail('ALREADY_CHECKED_IN');
  if(now>=window.end)fail('SHIFT_ENDED');
  return {checkIn:now,checkOut:null,...attendance(window,now,null)};
 }
 if(checkIn===null||checkOut!==null)fail('INVALID_CHECKOUT');
 return {checkIn,checkOut:now,...attendance(window,checkIn,now)};
}
