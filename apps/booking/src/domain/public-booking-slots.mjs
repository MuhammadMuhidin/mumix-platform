// Local operating-hours candidates only; actual capacity and price are verified by the server.
const offsets={'Asia/Jakarta':'+07:00','Asia/Pontianak':'+07:00','Asia/Makassar':'+08:00','Asia/Jayapura':'+09:00'};
const minute=60000,day=1440;
export function localDate(ms,timezone){
 return new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(ms);
}
export function addDate(date,days){
 const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}
export function timeMinutes(time){
 if(typeof time!=='string'||!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(time))return NaN;
 const [h,m]=time.split(':').map(Number);return h*60+m;
}
export function localStart(date,time,timezone){
 if(!offsets[timezone]||!Number.isFinite(timeMinutes(time)))return NaN;
 return Date.parse(date+'T'+time+':00'+offsets[timezone]);
}
function intervals(date,schedule){
 const weekday=new Date(date+'T00:00:00Z').getUTCDay(),ranges=[];
 for(let shift=-2;shift<=3;shift++)for(const p of schedule??[]){
  if(p.day===(weekday+shift+7)%7)ranges.push([p.start+shift*day,p.end+shift*day]);
 }
 ranges.sort((a,b)=>a[0]-b[0]);const merged=[];
 for(const [a,b] of ranges){const last=merged.at(-1);if(last&&a<=last[1])last[1]=Math.max(last[1],b);else merged.push([a,b]);}
 return merged;
}
export function fitsOperatingHours(date,time,duration,tenant,service,now){
 const m=timeMinutes(time),start=localStart(date,time,tenant.timezone);
 if(!Number.isFinite(start)||!Number.isFinite(m)||!Number.isInteger(duration)||duration<service.min||duration>service.max||(duration-service.min)%service.step)return false;
 if(start<now+Math.max(0,tenant.leadMin??0)*minute||start>now+(tenant.leadMax??525600)*minute)return false;
 const from=m-(service.bufferBefore??0),to=m+duration+(service.bufferAfter??0);
 return intervals(date,tenant.schedule).some(([a,b])=>a<=from&&to<=b);
}
export function suggestedTimes(date,duration,tenant,service,now){
 const values=new Set();
 for(const [a,b] of intervals(date,tenant.schedule)){
  const first=Math.max(0,a+(service.bufferBefore??0));
  for(let m=first;m<day&&m+duration+(service.bufferAfter??0)<=b;m+=30){
   const t=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
   if(fitsOperatingHours(date,t,duration,tenant,service,now))values.add(t);
  }
 }
 return [...values].sort();
}
