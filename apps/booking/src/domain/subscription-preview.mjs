// Display only; PostgreSQL remains authoritative for subscription activation.
export function subscriptionPreview(expiresAt,durationDays,now,subscriptionCount=0){
 const expiry=expiresAt?Date.parse(expiresAt):NaN;
 const active=Number.isFinite(expiry)&&expiry>now;
 const status=active?'Aktif':Number.isFinite(expiry)?'Kedaluwarsa':'Belum aktif';
 const transactionType=active?'Perpanjangan':Number.isFinite(expiry)||Number(subscriptionCount)>0?'Aktivasi kembali':'Aktivasi pertama';
 return {active,status,transactionType,end:Math.max(Number.isFinite(expiry)?expiry:0,now)+Number(durationDays)*86400000};
}
const dateFormat=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric'});
const timeFormat=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function formatSubscriptionDate(value){
 if(value==null||value==='')return 'Belum aktif';
 const d=new Date(value);
 if(!Number.isFinite(d.getTime()))return 'Belum aktif';
 return dateFormat.format(d)+', '+timeFormat.format(d).replace('.',':')+' WIB';
}
