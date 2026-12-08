// @ts-nocheck
'use client';
import {useState,useEffect} from 'react';
import {localDate} from '../../domain/public-booking-slots.mjs';
import {allDayRange} from '../../domain/operating-calendar.mjs';
const offsets={'Asia/Jakarta':'+07:00','Asia/Pontianak':'+07:00','Asia/Makassar':'+08:00','Asia/Jayapura':'+09:00'};
export default function BlockForm({data,busy,message,onSave}){
 const t=data.tenant,[allDay,setAllDay]=useState(false),[error,setError]=useState(''),[now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(id);},[]);
 function submit(e){
  e.preventDefault();setError('');const f=new FormData(e.currentTarget);
  try{
   const range=allDay?allDayRange(f.get('date'),t.timezone):{start:new Date(f.get('start')+offsets[t.timezone]).toISOString(),end:new Date(f.get('end')+offsets[t.timezone]).toISOString()};
   if(Date.parse(range.start)<now)throw Error('Waktu mulai blokir harus di masa mendatang. Untuk menutup hari ini, pilih waktu mulai yang belum lewat.');
   if(Date.parse(range.end)<=Date.parse(range.start))throw Error('Waktu selesai harus setelah waktu mulai.');
   onSave({action:'block',data:{resourceId:f.get('resourceId')||null,...range,reason:f.get('reason')?.trim?.()||''}});
  }catch(e){setError(e instanceof RangeError?'Isi tanggal dan jam yang valid.':e.message);}
 }
 return <form className="booking-work-form booking-guided-schedule" onSubmit={submit}><p>Blokir menutup reservasi sementara tanpa mengubah jam operasional reguler.</p><label>Sumber daya<select name="resourceId"><option value="">Seluruh usaha</option>{data.resources.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select><small>Pilih seluruh usaha untuk libur atau fasilitas tertentu untuk perawatan.</small></label>
 <label className="booking-work-check"><input type="checkbox" checked={allDay} onChange={e=>{setAllDay(e.target.checked);setError('');}}/>Sepanjang hari</label>
 {allDay?<label>Tanggal blokir<input name="date" type="date" min={localDate(now,t.timezone)} required/><small>Menutup dari 00:00 hingga 00:00 hari berikutnya, sesuai zona waktu usaha.</small></label>:<><label>Mulai ({t.timezone})<input type="datetime-local" name="start" required/></label><label>Selesai<input type="datetime-local" name="end" required/><small>Untuk blokir beberapa hari, pilih tanggal selesai yang sesuai.</small></label></>}
 <label>Alasan<input name="reason" required maxLength={150} placeholder="Contoh: Libur atau perawatan"/><small>Alasan hanya terlihat oleh pengelola.</small></label>{(error||message)&&<p className="booking-service-error" role="alert">{error||message}</p>}<button disabled={busy}>{busy?'Menyimpan…':'Blokir jadwal'}</button></form>;
}
