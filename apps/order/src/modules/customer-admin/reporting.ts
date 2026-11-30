// Jakarta month boundaries, independent of server timezone.
export function monthPeriod(raw:unknown,now=new Date()){
 const current=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit"}).formatToParts(now);
 const fallback=current.find(p=>p.type==="year")!.value+"-"+current.find(p=>p.type==="month")!.value;
 const month=typeof raw==="string"&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(raw)?raw:fallback;
 const [y,m]=month.split("-").map(Number);
 return {month,start:new Date(Date.UTC(y,m-1,1)-7*3600000),end:new Date(Date.UTC(y,m,1)-7*3600000)};
}
export function csvCell(value:string|number|bigint){
 const raw=String(value);
 // Prevent spreadsheet formula injection even after whitespace.
 const safe=/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(raw)?"'"+raw:raw;
 return '"'+safe.replaceAll('"','""')+'"';
}
export const expiryWindow=(now:Date)=>new Date(now.getTime()+7*86400000);
