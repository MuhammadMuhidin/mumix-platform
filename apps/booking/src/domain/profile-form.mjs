export const profileDefaults={description:'',address:'',contact:'',maps:'',accent:'#14544b',schedule:[],leadMin:30,leadMax:43200,holdMinutes:15,retryMinutes:15,maxRetries:2,lateMinutes:15};
export const profileNumbers=[
 ['leadMin','Minimal waktu sebelum reservasi (menit)',0,10080],
 ['leadMax','Maksimal waktu sebelum reservasi (menit)',1,525600],
 ['holdMinutes','Batas waktu pembayaran (menit)',1,1440],
 ['retryMinutes','Batas waktu perbaikan pembayaran (menit)',1,1440],
 ['maxRetries','Maksimal percobaan perbaikan',1,5],
 ['lateMinutes','Toleransi keterlambatan (menit)',0,180]
];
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
 if(numeric)return numeric[1]+' harus berupa bilangan bulat antara '+numeric[2]+' dan '+numeric[3]+'.';
 if(field==='contact')return 'Kontak maksimal 150 karakter.';
 if(field==='address'||field==='description')return 'Alamat dan deskripsi masing-masing maksimal 3000 karakter.';
 if(!field&&issue?.code==='custom')return 'Waktu reservasi maksimal tidak boleh kurang dari waktu minimal.';
 return 'Periksa kembali data profil usaha.';
}
