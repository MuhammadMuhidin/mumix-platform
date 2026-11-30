const minute=60000,day=1440;
const formatters=new Map();
export const MINUTE=minute;
export function localParts(ms,timezone){
 let fmt=formatters.get(timezone);if(!fmt){fmt=new Intl.DateTimeFormat('en-US',{timeZone:timezone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});formatters.set(timezone,fmt);}
 const p=Object.fromEntries(fmt.formatToParts(ms).map(x=>[x.type,x.value]));
 return {day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday),minute:Number(p.hour)*60+Number(p.minute)};
}
export function isOpen(ms,timezone,periods){
 const p=localParts(ms,timezone);
 return periods.some(x=>(x.day===p.day&&p.minute>=x.start&&p.minute<x.end)||((x.day+1)%7===p.day&&x.end>day&&p.minute<x.end-day));
}
export function openRange(start,end,timezone,periods){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start%minute||end%minute||end<=start||end-start>1920*minute||!Array.isArray(periods))return false;
 // Indonesian time zones have whole-minute offsets and no DST; check every covered minute.
 for(let ms=start;ms<end;ms+=minute)if(!isOpen(ms,timezone,periods))return false;
 return true;
}
export function quote(service,start,end,participants,timezone){
 const policy=service.config,base=BigInt(service.price),duration=(end-start)/minute;
 if(!Number.isInteger(duration)||duration<service.duration_min||duration>service.duration_max||(duration-service.duration_min)%service.duration_step||!Number.isInteger(participants)||participants<service.min_participants||participants>service.max_participants)throw new Error('INVALID_RANGE');
 let numerator=0n;
 if(policy.pricing==='session')numerator=base*60n;
 else for(let ms=start;ms<end;ms+=minute){
 const p=localParts(ms,timezone),rate=policy.rates.find(r=>r.day===p.day&&p.minute>=r.start&&p.minute<r.end);
 numerator+=rate?BigInt(rate.amount):base;
 }
 if(policy.perParticipant)numerator*=BigInt(participants);
 const total=(numerator+30n)/60n;
 if(total>1000000000000n)throw new Error('PRICE_LIMIT');
 let upfront=0n;
 if(service.payment_mode==='prepaid')upfront=total;
 if(service.payment_mode==='deposit'&&total>0n){upfront=policy.depositKind==='percent'?(total*BigInt(policy.depositValue)+50n)/100n:BigInt(policy.depositValue);if(upfront<=0n||upfront>=total)throw new Error('INVALID_DP');}
 return {total:Number(total),upfront:Number(upfront)};
}
export function normalizePhone(value){
 if(typeof value!=='string'||!/^[+0-9 ()-]+$/.test(value))throw new Error('INVALID_PHONE');
 let p=value.replace(/[ ()-]/g,'');if(p.startsWith('+'))p=p.slice(1);if(p.startsWith('0'))p='62'+p.slice(1);
 if(!/^62[1-9][0-9]{7,12}$/.test(p))throw new Error('INVALID_PHONE');return '+'+p;
}
export function validateAnswers(fields,raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('INVALID_ANSWERS');
 const values={};
 if(Object.keys(raw).some(k=>!fields.some(f=>f.key===k)))throw new Error('INVALID_ANSWERS');
 for(const f of fields){const v=raw[f.key];if(v===undefined||v===''){if(f.required)throw new Error('REQUIRED_ANSWER');continue;}
 if(f.type==='number'?(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e12):typeof v!=='string'||v.length>(f.type==='long_text'?2000:300)||f.type==='choice'&&!f.options.includes(v))throw new Error('INVALID_ANSWER');
 values[f.key]=v;}return values;
}
