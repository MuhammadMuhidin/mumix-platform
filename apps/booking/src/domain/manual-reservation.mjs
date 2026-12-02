import {localDate,localStart,suggestedTimes,durationError,participantError,dateError,timeError} from './public-booking-slots.mjs';
export const minute=60000;
export function durationLabel(n){const hours=Math.floor(n/60),minutes=n%60;return [hours?hours+' jam':'',minutes?minutes+' menit':''].filter(Boolean).join(' ')||'0 menit';}
export function durationOptions(s){if(!s||!Number.isInteger(s.step)||s.step<1||s.max<s.min)return [];return Array.from({length:Math.floor((s.max-s.min)/s.step)+1},(_,i)=>s.min+i*s.step);}
export function initialSelection(s,date){return {serviceId:s?.id||'',date,time:'',sessionId:'',duration:s?.min??1,participants:s?.minParticipants??1,selected:{}};}
export function dateBounds(t,now){return {first:localDate(now+Math.max(0,t.leadMin??0)*minute,t.timezone),last:localDate(now+(t.leadMax??525600)*minute,t.timezone)};}
export function slotCandidates(s,t,v,now,customTime=''){
 if(!s||participantError(v.participants,s))return [];
 const shared=s.groups.some(r=>r.kind==='shared');
 const base={serviceId:s.id,participants:v.participants,selected:shared?{}:v.selected};
 if(shared)return s.sessions.filter(ss=>localDate(Date.parse(ss.starts_at),t.timezone)===v.date&&Date.parse(ss.starts_at)>=now+(t.leadMin??0)*minute&&Date.parse(ss.starts_at)<=now+(t.leadMax??525600)*minute&&Number(ss.capacity)>=v.participants).map(ss=>({key:ss.id,range:{...base,start:new Date(ss.starts_at).toISOString(),end:new Date(ss.ends_at).toISOString(),sessionId:ss.id}}));
 if(durationError(v.duration,s)||dateError(v.date,t,now)||s.groups.some(g=>g.selection==='manual'&&!v.selected[g.key]))return [];
 const times=suggestedTimes(v.date,v.duration,t,s,now);
 if(customTime&&!timeError(v.date,customTime,v.duration,t,s,now)&&!times.includes(customTime))times.push(customTime);
 return times.sort().map(time=>{const start=localStart(v.date,time,t.timezone);return {key:time,range:{...base,start:new Date(start).toISOString(),end:new Date(start+v.duration*minute).toISOString(),sessionId:null}};});
}
