const ms=60000;
export function attendanceWindow(start,end,lateMinutes=15,earlyMinutes=15){
 const s=+new Date(start),e=+new Date(end);
 return {earlyAt:s-earlyMinutes*ms,lateAt:Math.min(e,s+lateMinutes*ms),end:e};
}
export function operationState(b,now=Date.now()){
 const {earlyAt,lateAt,end}=attendanceWindow(b.start,b.end,b.lateMinutes??15,b.earlyMinutes??15);
 if(b.status==='confirmed'){
  if(now>=end)return {label:'Jadwal berakhir · belum check-in',canCheckin:false,canNoShow:true};
  if(now>=lateAt)return {label:'Terlambat '+Math.max(0,Math.floor((now-+new Date(b.start))/ms))+' menit',canCheckin:true,canNoShow:true};
  return {label:now>=earlyAt?'Menunggu kedatangan':'Terkonfirmasi',canCheckin:now>=earlyAt,canNoShow:false};
 }
 if(b.status==='checked_in')return {label:now<end?'Sedang berlangsung':Number(b.net??b.balance?.net??0)<Number(b.total)?'Menunggu pelunasan':'Perlu penyelesaian'};
 return {};
}
