export const profileDefaults={description:'',address:'',contact:'',maps:'',accent:'#14544b',schedule:[],leadMin:30,leadMax:43200,holdMinutes:15,retryMinutes:15,maxRetries:2,lateMinutes:15,earlyMinutes:15,verificationMinutes:60,approvalMinutes:60};
export const profileNumbers=[
 ['leadMin','Minimal waktu sebelum reservasi (menit)',0,10080],
 ['leadMax','Maksimal waktu sebelum reservasi (menit)',1,525600],
 ['holdMinutes','Batas waktu pembayaran (menit)',1,1440],
 ['retryMinutes','Batas waktu perbaikan pembayaran (menit)',1,1440],
 ['maxRetries','Maksimal percobaan perbaikan',1,5],
 ['lateMinutes','Toleransi keterlambatan (menit)',0,180],
 ['earlyMinutes','Check-in sebelum jadwal (menit)',0,180],
 ['verificationMinutes','Target verifikasi pembayaran (menit)',1,1440],
 ['approvalMinutes','Target persetujuan reservasi (menit)',1,1440]
];
export const ruleGroups=[
 {title:'Pemesanan',icon:'calendar',description:'Atur kapan pengunjung dapat memesan jadwal.',keys:['leadMin','leadMax']},
 {title:'Pembayaran & konfirmasi',icon:'wallet',description:'Atur batas pembayaran dan target pelayanan pengelola.',keys:['holdMinutes','retryMinutes','maxRetries','verificationMinutes','approvalMinutes']},
 {title:'Kedatangan pengunjung',icon:'clock',description:'Atur waktu kedatangan sebelum dan sesudah jadwal dimulai.',keys:['earlyMinutes','lateMinutes']}
];
export const ruleLabels={
 leadMin:'Pemesanan paling lambat',leadMax:'Pemesanan paling jauh',holdMinutes:'Waktu untuk menyelesaikan pembayaran',retryMinutes:'Waktu untuk memperbaiki pembayaran',maxRetries:'Kesempatan kirim ulang bukti pembayaran',verificationMinutes:'Target verifikasi pembayaran',approvalMinutes:'Target persetujuan reservasi',earlyMinutes:'Check-in paling awal',lateMinutes:'Toleransi keterlambatan'
};
export const ruleHints={
 leadMin:'Pengunjung harus memesan setidaknya selama waktu ini sebelum jadwal dimulai. Nol berarti boleh memesan mendekati waktu mulai.',
 leadMax:'Seberapa jauh jadwal ke depan dapat dipesan, dihitung dari saat pengunjung memesan.',
 holdMinutes:'Slot ditahan selama pengunjung membayar atau menunggu persetujuan awal jika berlaku; tidak melewati awal jadwal.',
 retryMinutes:'Waktu untuk memperbaiki pembayaran setelah ditinjau pengelola, paling lama hingga jadwal dimulai.',
 maxRetries:'Jumlah kesempatan mengirim ulang bukti, tidak termasuk pengiriman pertama.',
 verificationMinutes:'Target bagi pengelola untuk memeriksa bukti. Jika terlewati, sistem memberi perhatian pada antrean; bukan penolakan otomatis.',
 approvalMinutes:'Target bagi pengelola untuk menyetujui pengajuan. Target ini tidak memperpanjang batas penahanan slot.',
 earlyMinutes:'Pengunjung yang sudah terkonfirmasi dapat check-in lebih awal jika syarat pembayaran terpenuhi.',
 lateMinutes:'Setelah batas ini, pengelola dapat menandai pengunjung tidak hadir. Keterlambatan tidak menambah durasi.'
};
export function ruleRange(key){const [, ,min,max]=profileNumbers.find(row=>row[0]===key);return key==='maxRetries'?min+'–'+max+' kali':leadTimeDescription(min)+' – '+leadTimeDescription(max);}
const minuteFactors={minute:1,hour:60,day:1440};
export const leadTimeUnits={leadMin:['minute','hour','day'],leadMax:['minute','hour','day'],holdMinutes:['minute','hour'],retryMinutes:['minute','hour'],verificationMinutes:['minute','hour'],approvalMinutes:['minute','hour'],earlyMinutes:['minute','hour'],lateMinutes:['minute','hour']};
export const leadUnitLabels={minute:'Menit',hour:'Jam',day:'Hari'};
export function leadTimeInput(key,minutes,preferredUnit){
 const units=leadTimeUnits[key];
 const unit=units.includes(preferredUnit)?preferredUnit:units.includes('day')&&minutes>0&&minutes%1440===0?'day':units.includes('hour')&&minutes>0&&minutes%60===0?'hour':units[0];
 // Eight decimal places are sufficient to round back to the exact stored minute, even in days.
 return {unit,value:String(Number((minutes/minuteFactors[unit]).toFixed(8)))};
}
export function leadTimeMinutes(key,value,unit){
 if(!leadTimeUnits[key]?.includes(unit)||typeof value!=='string'||!value.trim())return NaN;
 const n=Number(value);
 if(!Number.isFinite(n)||n<0)return NaN;
 const minutes=Math.round(n*minuteFactors[unit]);
 const [, ,min,max]=profileNumbers.find(([field])=>field===key);
 return Number.isSafeInteger(minutes)&&minutes>=min&&minutes<=max?minutes:NaN;
}
export function leadTimeDescription(minutes){
 if(!Number.isSafeInteger(minutes)||minutes<0)return null;
 const parts=[[Math.floor(minutes/1440),'hari'],[Math.floor(minutes%1440/60),'jam'],[minutes%60,'menit']];
 return parts.filter(([n])=>n>0).map(([n,label])=>n+' '+label).join(' ')||'0 menit';
}
export function minuteToTime(minute){
 const m=minute%1440;
 return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
}
export function timeToMinute(time){
 if(!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(time))return NaN;
 const [h,m]=time.split(':').map(Number);return h*60+m;
}
export const scheduleDays=['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
export function scheduleToForm(schedule){
 return schedule.map(p=>({day:p.day,start:minuteToTime(p.start),end:minuteToTime(p.end),fullDayConfirmed:p.end-p.start===1440}));
}
export function scheduleRow(row){
 const start=timeToMinute(row.start),end=timeToMinute(row.end),day=Number(row.day);
 const valid=Number.isFinite(start)&&Number.isFinite(end);
 const fullDay=valid&&start===end;
 const nextDay=valid&&(end<start||(fullDay&&row.fullDayConfirmed===true));
 const duration=valid?end+(nextDay?1440:0)-start:NaN;
 return {day,start,end:end+(nextDay?1440:0),fullDay,nextDay,duration,valid};
}
export function updateScheduleRow(row,key,value){
 const changed=row[key]!==value;
 return {...row,[key]:value,...(changed&&['day','start','end'].includes(key)?{fullDayConfirmed:false}:{})};
}
export function scheduleFromForm(rows){
 return rows.map(row=>{const {day,start,end}=scheduleRow(row);return {day,start,end};});
}
export function scheduleSummary(row){
 const {day,fullDay,nextDay,duration,valid}=scheduleRow(row);
 if(!valid||!scheduleDays[day])return null;
 if(fullDay&&!row.fullDayConfirmed)return 'Jam buka dan tutup sama. Konfirmasi jika usaha buka 24 jam.';
 const hours=Math.floor(duration/60),minutes=duration%60;
 const length=[hours?hours+' jam':'',minutes?minutes+' menit':''].filter(Boolean).join(' ');
 return scheduleDays[day]+', '+row.start+' – '+(nextDay?scheduleDays[(day+1)%7]+', ':'')+row.end+' · '+length+(fullDay?' (buka 24 jam)':'');
}
export function profileValidationMessage(issue){
 const [field,index,part]=issue?.path??[];
 if(field==='schedule'){
  if(typeof index!=='number')return 'Tambahkan minimal satu dan maksimal 28 jadwal operasional.';
  const prefix='Periksa jam operasional jadwal '+(index+1)+'. ';
  if(issue.code==='invalid_type'&&(part==='start'||part==='end'))return prefix+'Jam buka dan tutup harus diisi dengan waktu yang valid.';
  return prefix+'Durasi harus lebih dari 0 dan maksimal 24 jam. Jam tutup yang lebih awal otomatis dianggap hari berikutnya. Jika jam buka dan tutup sama, konfirmasi operasional 24 jam.';
 }
 if(field==='slug')return 'Alamat reservasi harus 3–63 karakter, menggunakan huruf kecil, angka atau tanda hubung.';
 if(field==='name')return 'Nama usaha wajib diisi (maksimal 150 karakter).';
 if(field==='timezone')return 'Pilih zona waktu yang tersedia.';
 if(field==='maps')return 'Masukkan tautan Google Maps yang valid.';
 if(field==='accent')return 'Pilih warna yang valid.';
 const numeric=profileNumbers.find(([key])=>key===field);
 if(numeric)return ruleLabels[field]+' tidak valid. Rentang: '+ruleRange(field)+'.';
 if(field==='contact')return 'Kontak maksimal 150 karakter.';
 if(field==='address'||field==='description')return 'Alamat dan deskripsi masing-masing maksimal 3000 karakter.';
 if(!field&&issue?.code==='custom')return 'Waktu reservasi maksimal tidak boleh kurang dari waktu minimal.';
 return 'Periksa kembali data profil usaha.';
}

export function ruleValues(inputs,retries){return Object.fromEntries(profileNumbers.map(([key])=>[key,key==='maxRetries'?Number(retries):leadTimeMinutes(key,inputs[key]?.value,inputs[key]?.unit)]));}
export function ruleSimulation(values,start=840,duration=60){
 if(profileNumbers.some(([key,,min,max])=>!Number.isSafeInteger(values[key])||values[key]<min||values[key]>max)||values.leadMin>values.leadMax)return null;
 const clock=value=>{const day=Math.floor(value/1440),m=((value%1440)+1440)%1440;const time=minuteToTime(m).replace(':','.');return day<0?Math.abs(day)+' hari sebelumnya, '+time:day>0?day+' hari berikutnya, '+time:time;};
 return {bookingDeadline:clock(start-values.leadMin),earliestCheckin:clock(start-values.earlyMinutes),start:clock(start),lateUntil:clock(Math.min(start+duration,start+values.lateMinutes)),end:clock(start+duration),bookingHorizon:leadTimeDescription(values.leadMax),paymentWindow:leadTimeDescription(values.holdMinutes),retryWindow:leadTimeDescription(values.retryMinutes),retries:values.maxRetries,totalUploads:1+values.maxRetries,verificationTarget:leadTimeDescription(values.verificationMinutes),approvalTarget:leadTimeDescription(values.approvalMinutes)};
}
export function snapshotRules(snapshot={}){
 // Historical lead-time settings were not stored before this version. Do not invent them from current configuration.
 return Object.fromEntries(profileNumbers.map(([key])=>[key,Number.isSafeInteger(snapshot[key])?snapshot[key]:['earlyMinutes','verificationMinutes','approvalMinutes'].includes(key)?profileDefaults[key]:null]));
}
export function snapshotRuleRows(rules={}){
 return ruleGroups.map(group=>({...group,rows:group.keys.map(key=>({key,label:ruleLabels[key],value:rules[key]==null?'Tidak tercatat':key==='maxRetries'?rules[key]+' kali':leadTimeDescription(rules[key])+(key==='earlyMinutes'||key==='leadMin'?' sebelum jadwal':key==='leadMax'?' ke depan':'')}))}));
}
