import {intervals,localStart,localDate,addDate} from './public-booking-slots.mjs';
const minute=60000,day=1440;
// Inclusive minute-start intervals. Busy intervals are half-open like the database.
export function mergeStarts(ranges){
 const out=[];for(const [a,b] of ranges.filter(([a,b])=>a<=b).sort((x,y)=>x[0]-y[0])){const last=out.at(-1);if(last&&a<=last[1]+1)last[1]=Math.max(last[1],b);else out.push([a,b]);}return out;
}
export function intersectStarts(a,b){
 const out=[];let i=0,j=0;while(i<a.length&&j<b.length){const lo=Math.max(a[i][0],b[j][0]),hi=Math.min(a[i][1],b[j][1]);if(lo<=hi)out.push([lo,hi]);if(a[i][1]<b[j][1])i++;else j++;}return out;
}
function subtractStarts(base,forbidden){
 const out=[];for(const [a,b] of base){let cursor=a;for(const [lo,hi] of forbidden){if(hi<cursor)continue;if(lo>b)break;if(lo>cursor)out.push([cursor,Math.min(b,lo-1)]);cursor=Math.max(cursor,hi+1);if(cursor>b)break;}if(cursor<=b)out.push([cursor,b]);}return out;
}
export function exclusiveDateAvailable(date,tenant,service,groups,busyByResource,selected,duration,now,previous=null){
 const midnight=localStart(date,'00:00',tenant.timezone);
 const first=Math.max(0,Math.ceil((now+Math.max(0,tenant.leadMin??0)*minute-midnight)/minute));
 const last=Math.min(day-1,Math.floor((now+(tenant.leadMax??525600)*minute-midnight)/minute));
 const before=service.buffer_before,after=service.buffer_after;
 const base=mergeStarts(intervals(date,tenant.schedule).map(([a,b])=>[Math.max(first,a+before),Math.min(last,b-duration-after)]));
 let starts=base;
 for(const [key,choices] of Object.entries(groups)){
  const allowed=selected[key]?choices.filter(r=>r.id===selected[key]):choices;
  const free=mergeStarts(allowed.flatMap(r=>{
   const forbidden=mergeStarts((busyByResource.get(r.id)||[]).map(([a,b])=>[Math.floor((a-midnight)/minute-duration-after)+1,Math.ceil((b-midnight)/minute+before)-1]));
   return subtractStarts(base,forbidden);
  }));
  starts=intersectStarts(starts,free);
  if(!starts.length)return false;
 }
 if(previous&&+previous.end-+previous.start===duration*minute){const m=(+previous.start-midnight)/minute;if(Number.isInteger(m))starts=subtractStarts(starts,[[m,m]]);}
 return starts.length>0;
}
export function calendarDates(first,last){
 const result=[];for(let d=first;d<=last&&result.length<32;d=addDate(d,1))result.push(d);return result;
}
