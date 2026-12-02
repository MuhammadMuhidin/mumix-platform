
import {addDate,localStart,operatingWindows,fullyCovered,overlapsClosure} from './public-booking-slots.mjs';
export function formatScheduleConflict(start,end,zone){
 const format=x=>new Date(x).toLocaleString('id-ID',{timeZone:zone,dateStyle:'medium',timeStyle:'short'});
 return format(start)+' – '+format(end);
}
export function allDayRange(date,zone){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date??''))throw Error('Pilih tanggal blokir.');
 const start=localStart(date,'00:00',zone);
 if(!Number.isFinite(start)||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw Error('Tanggal blokir tidak valid.');
 return {start:new Date(start).toISOString(),end:new Date(localStart(addDate(date,1),'00:00',zone)).toISOString()};
}
export function calendarDay(date,tenant,blocks){
 const windows=operatingWindows(date,{timezone:tenant.timezone,schedule:tenant.config.schedule});
 const global=blocks.filter(b=>b.resource_id===null);
 const closed=windows.length>0&&windows.every(([a,b])=>fullyCovered(a,b,global));
 const partial=!closed&&windows.some(([a,b])=>overlapsClosure(a,b,global));
 return {windows,status:!windows.length?'Tutup':closed?'Diblokir':partial?'Diblokir sebagian':'Buka'};
}

export function calendarPresentation(status,blocks,sessions,complete=true){
 if(!complete)return {tone:'unknown',hasSessions:false,label:'Status belum lengkap'};
 const resourceBlock=blocks.some(b=>b.resource_id!==null);
 const tone=status==='Tutup'?'closed':status==='Diblokir'?'blocked':status==='Diblokir sebagian'||resourceBlock?'partial':'open';
 return {tone,hasSessions:sessions.length>0,label:status+(resourceBlock?', ada blokir sumber daya':'')};
}
