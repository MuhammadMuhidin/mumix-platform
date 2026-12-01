import {quote} from './availability.mjs';
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function durationChoices(v){
 const {durationMin:min,durationMax:max,durationStep:step}=v;
 if(!integer(min,1,1440)||!integer(max,min,1440)||!integer(step,1,1440)||(max-min)%step)return [];
 return Array.from({length:(max-min)/step+1},(_,i)=>min+i*step);
}
export function basePaymentPreview(v,duration,participants){
 if(!durationChoices(v).includes(duration)||!integer(v.price,0,1000000000000)||!integer(participants,v.minParticipants,v.maxParticipants))return null;
 try{return quote({price:v.price,duration_min:v.durationMin,duration_max:v.durationMax,duration_step:v.durationStep,min_participants:v.minParticipants,max_participants:v.maxParticipants,payment_mode:v.paymentMode,config:{...v.config,rates:[]}},0,duration*60000,participants,'Asia/Jakarta');}catch{return null;}
}
export function serviceStepError(v,step){
 const c=v.config;
 if(step===0&&!v.name.trim())return 'Nama layanan wajib diisi.';
 if(step===1){
  if(!durationChoices(v).length)return 'Durasi minimal, maksimal dan kelipatan harus membentuk rentang valid (1–1440 menit).';
  if(!integer(v.minParticipants,1,1000)||!integer(v.maxParticipants,v.minParticipants,1000))return 'Peserta maksimal tidak boleh kurang dari peserta minimal (1–1000).';
  if(!integer(v.bufferBefore,0,240)||!integer(v.bufferAfter,0,240))return 'Jeda sebelum dan sesudah harus 0–240 menit. Periksa pengaturan lanjutan.';
 }
 if(step===2){
  if(!v.groups.length||v.groups.some(g=>!g.resources.length))return 'Pilih minimal satu sumber daya di setiap kelompok.';
  const ids=v.groups.flatMap(g=>g.resources);if(new Set(ids).size!==ids.length)return 'Sumber daya tidak boleh digunakan di lebih dari satu kelompok.';
 }
 if(step===3){
  if(!integer(v.price,0,1000000000000))return 'Harga dasar harus berupa angka bulat 0–1 triliun rupiah.';
  if(c.pricing==='session'&&c.rates.length)return 'Hapus tarif khusus atau pilih harga per jam.';
  if(!integer(c.depositValue,0,c.depositKind==='percent'?100:1000000000000))return 'Nilai uang muka tidak valid. Periksa pengaturan uang muka.';
  if(v.paymentMode==='deposit'&&(c.depositValue===0||c.depositKind==='percent'&&c.depositValue>=100))return 'Uang muka harus lebih dari nol dan, untuk persentase, kurang dari 100%.';
  for(let i=0;i<c.rates.length;i++){const r=c.rates[i];if(!integer(r.start,0,1439)||!integer(r.end,1,1440)||r.end<=r.start||!integer(r.amount,0,1000000000000))return 'Periksa jam dan nominal tarif khusus '+(i+1)+'.';if(c.rates.slice(0,i).some(a=>a.day===r.day&&a.start<r.end&&r.start<a.end))return 'Tarif khusus tidak boleh bertumpang tindih pada hari yang sama.';}
 }
 if(step===4){
  if(!integer(c.reschedule.cutoffMinutes,0,525600)||!integer(c.reschedule.maxChanges,0,10))return 'Periksa batas waktu dan jumlah penjadwalan ulang.';
  if(c.refundRules.some(r=>!integer(r.minMinutes,0,525600)||!integer(r.percent,0,100)))return 'Aturan pengembalian harus memiliki batas menit dan persentase yang valid.';
  if(new Set(c.refundRules.map(r=>r.minMinutes)).size!==c.refundRules.length)return 'Batas waktu pengembalian tidak boleh duplikat.';
 }
 if(step===5){
  for(const f of c.fields){if(!f.label.trim())return 'Isi semua pertanyaan atau hapus pertanyaan yang kosong.';if(f.type==='choice'&&(!f.options.length||f.options.length>30||f.options.some(x=>!x.trim()||x.trim().length>150)||new Set(f.options.map(x=>x.trim())).size!==f.options.length))return 'Isi 1–30 pilihan jawaban yang berbeda, tanpa baris kosong.';}
 }
 return '';
}
