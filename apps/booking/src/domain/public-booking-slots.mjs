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
export function intervals(date,schedule){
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
 return intervals(date,tenant.schedule).some(([a,b])=>a<=from&&to<=b)&&!overlapsClosure(start-(service.bufferBefore??0)*minute,start+(duration+(service.bufferAfter??0))*minute,tenant.closures);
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

export function durationError(duration,s){
 if(!Number.isInteger(duration)||duration<s.min||duration>s.max)return s.min===s.max?'Durasi layanan ini harus '+s.min+' menit.':'Durasi harus antara '+s.min+' dan '+s.max+' menit.';
 if((duration-s.min)%s.step)return 'Durasi harus mengikuti kelipatan '+s.step+' menit dari '+s.min+' menit. Contoh: '+[s.min,s.min+s.step,s.min+2*s.step].filter(n=>n<=s.max).join(', ')+' menit.';
 return '';
}
export function participantError(n,s){
 if(!Number.isInteger(n)||n<s.minParticipants)return 'Minimal '+s.minParticipants+' peserta.';
 if(n>s.maxParticipants)return 'Maksimal '+s.maxParticipants+' peserta.';
 return '';
}
export function isOperatingDate(date,tenant){
 return intervals(date,tenant.schedule).some(([a,b])=>a<day&&b>0);
}
export function dateError(date,tenant,now){
 if(!date||!Number.isFinite(Date.parse(date+'T00:00:00Z')))return 'Pilih tanggal reservasi.';
 const first=localDate(now+Math.max(0,tenant.leadMin??0)*minute,tenant.timezone),last=localDate(now+(tenant.leadMax??525600)*minute,tenant.timezone);
 if(date<first)return 'Tanggal ini sudah lewat atau terlalu dekat dengan waktu sekarang.';
 if(date>last)return 'Tanggal ini melewati batas pemesanan yang diizinkan.';
 if(!isOperatingDate(date,tenant))return 'Usaha tutup pada tanggal ini. Pilih tanggal operasional lain.';
 if(isClosedDate(date,tenant))return 'Reservasi ditutup pada tanggal ini. Pilih tanggal lain.';
 return '';
}
export function timeError(date,time,duration,tenant,s,now){
 if(!time)return 'Pilih jam reservasi.';
 const start=localStart(date,time,tenant.timezone),m=timeMinutes(time);
 if(!Number.isFinite(start)||!Number.isFinite(m))return 'Masukkan jam yang valid (00:00–23:59).';
 if(start<now+Math.max(0,tenant.leadMin??0)*minute)return 'Jam terlalu dekat atau sudah lewat. Reservasi minimal '+(tenant.leadMin??0)+' menit sebelumnya.';
 if(start>now+(tenant.leadMax??525600)*minute)return 'Jam melewati batas waktu pemesanan ('+(tenant.leadMax??525600)+' menit ke depan).';
 const ranges=intervals(date,tenant.schedule);
 if(!ranges.some(([a,b])=>a<=m&&m<b))return 'Jam mulai di luar jam operasional. Pilih jam yang tercantum.';
 if(!ranges.some(([a,b])=>a<=m&&m+duration<=b))return 'Durasi ini melewati jam tutup atau jeda operasional. Pilih jam lebih awal atau durasi lebih pendek.';
 if(overlapsClosure(start-(s.bufferBefore??0)*minute,start+(duration+(s.bufferAfter??0))*minute,tenant.closures))return 'Jadwal ini diblokir sementara oleh usaha. Pilih jam lain.';
 if(!fitsOperatingHours(date,time,duration,tenant,s,now))return 'Jadwal tidak cukup untuk waktu persiapan atau jeda layanan. Pilih jam lain.';
 return '';
}
export function monthCells(month){
 const first=month+'-01',weekday=(new Date(first+'T00:00:00Z').getUTCDay()+6)%7;
 return Array.from({length:42},(_,i)=>addDate(first,i-weekday));
}
export function moveMonth(month,delta){
 const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,7);
}
export function bookingError(message){
 return ({
 'INVALID_RANGE':'Durasi atau jumlah peserta tidak sesuai ketentuan layanan. Periksa pilihan Anda.',
 'INVALID_DP':'Uang muka layanan tidak dapat dihitung. Hubungi pemilik usaha.',
 'PRICE_LIMIT':'Total biaya melebihi batas yang diizinkan. Kurangi durasi atau peserta.',
 'Di luar jadwal operasional':'Jadwal berada di luar jam operasional, termasuk waktu persiapan dan jeda layanan. Pilih jam lain.',
 'Di luar batas pengajuan':'Jadwal terlalu dekat atau terlalu jauh dari waktu sekarang. Pilih tanggal atau jam lain.',
 'Jadwal tidak tersedia':'Jam atau fasilitas yang dipilih sudah tidak tersedia. Pilih jam atau fasilitas lain.',
 'Sesi tidak tersedia':'Sesi ini tidak lagi tersedia. Pilih sesi lain.',
 'Kapasitas tidak mencukupi':'Kapasitas tersisa tidak cukup untuk jumlah peserta. Kurangi peserta atau pilih sesi lain.',
 'Pilihan sumber daya tidak valid':'Pilihan fasilitas tidak valid atau sudah berubah. Pilih kembali fasilitas.',
 'Sumber daya tidak tersedia':'Fasilitas layanan sedang tidak tersedia. Pilih layanan lain atau hubungi pemilik usaha.',
 'INVALID_PHONE':'Masukkan nomor WhatsApp Indonesia yang valid.',
 'REQUIRED_ANSWER':'Lengkapi pertanyaan yang wajib dijawab.',
 'INVALID_ANSWER':'Periksa kembali format jawaban.',
 'Harga atau ketentuan berubah. Periksa ulang.':'Harga atau ketentuan berubah. Periksa kembali jadwal dan harga sebelum melanjutkan.'
 })[message]||message||'Permintaan gagal. Coba kembali.';
}

export function overlapsClosure(start,end,closures=[]){
 return closures.some(x=>Date.parse(x.starts_at)<end&&Date.parse(x.ends_at)>start);
}
export function operatingWindows(date,tenant){
 const base=localStart(date,'00:00',tenant.timezone);
 return intervals(date,tenant.schedule).filter(([a,b])=>a<day&&b>0).map(([a,b])=>[base+Math.max(0,a)*minute,base+Math.min(day,b)*minute]);
}
export function fullyCovered(start,end,closures=[]){
 if(end<=start)return false;
 let cursor=start;
 for(const [a,b] of closures.map(x=>[Date.parse(x.starts_at),Date.parse(x.ends_at)]).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>a).sort((x,y)=>x[0]-y[0])){
  if(a>cursor)break;
  if(b>cursor)cursor=b;
  if(cursor>=end)return true;
 }
 return false;
}
export function isClosedDate(date,tenant){
 const windows=operatingWindows(date,tenant);
 return windows.length>0&&windows.every(([a,b])=>fullyCovered(a,b,tenant.closures));
}
