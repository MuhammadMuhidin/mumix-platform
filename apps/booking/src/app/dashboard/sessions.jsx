'use client';
import {friendlyError} from '../../domain/visible-polling.mjs';
import {Empty} from './work-ui';
import {useState} from 'react';
import {openRange} from '../../domain/availability.mjs';
const tzOffset={'Asia/Jakarta':'+07:00','Asia/Pontianak':'+07:00','Asia/Makassar':'+08:00','Asia/Jayapura':'+09:00'};
export default function Sessions({data,onSaved}){const [serviceId,setServiceId]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const t=data.tenant,services=data.services.filter(s=>s.active&&data.groups.some(g=>g.service_id===s.id&&data.resources.some(r=>r.id===g.resource_id&&r.kind==='shared'&&r.active)));
 const service=services.find(s=>s.id===serviceId);
 const g=data.groups.filter(x=>x.service_id===serviceId),groups=Object.entries(Object.groupBy(g,x=>x.group_key)),shared=service&&g.find(x=>data.resources.some(r=>r.id===x.resource_id&&r.kind==='shared'&&r.active));
 async function send(body){setBusy(true);setMsg('');try{const r=await fetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),j=await r.json();if(!r.ok)throw Error(j.error);await onSaved();setMsg('Sesi tersimpan');}catch(e){setMsg(friendlyError(e));}finally{setBusy(false);}}
 function submit(e){
  e.preventDefault();if(busy)return;if(!service||!shared){setMsg('Pilih layanan bersama terlebih dahulu.');return;}const f=new FormData(e.currentTarget);
  try{
   const start=new Date(f.get('start')+tzOffset[t.timezone]),end=new Date(f.get('end')+tzOffset[t.timezone]),capacity=Number(f.get('capacity')),duration=(+end-+start)/60000;
   if(!Number.isFinite(+start)||!Number.isFinite(+end)||duration<=0)throw Error('Waktu selesai harus setelah waktu mulai.');
   if(+start<Date.now())throw Error('Sesi harus dimulai di masa mendatang.');
   if(duration<service.duration_min||duration>service.duration_max||(duration-service.duration_min)%service.duration_step)throw Error('Durasi sesi harus '+service.duration_min+'–'+service.duration_max+' menit, mengikuti kelipatan '+service.duration_step+' menit dari durasi minimal.');
   if(!openRange(+start-service.buffer_before*60000,+end+service.buffer_after*60000,t.timezone,t.config.schedule))throw Error('Sesi atau jeda layanan berada di luar jam operasional. Pilih waktu lain atau atur jam usaha.');
   const max=data.resources.find(r=>r.id===shared.resource_id)?.capacity??0;
   if(!Number.isInteger(capacity)||capacity<service.min_participants||capacity>max)throw Error('Kapasitas sesi harus '+service.min_participants+'–'+max+' peserta.');
   const selected={};for(const [k] of groups)if(f.get(k))selected[k]=f.get(k);
   send({action:'create',data:{serviceId,resourceId:shared.resource_id,start:start.toISOString(),end:end.toISOString(),capacity,selected}});
  }catch(e){setMsg(friendlyError(e));}
 }
 return <section className="booking-work-panel"><h2>Sesi terjadwal</h2>{!data.sessions.length&&<Empty>Belum ada sesi terjadwal.</Empty>}{data.sessions.map(s=><p key={s.id}>{data.services.find(x=>x.id===s.service_id)?.name} · {new Date(s.starts_at).toLocaleString('id-ID',{timeZone:t.timezone})} · {s.capacity} peserta · {s.active?'Aktif':'Nonaktif'} {s.active&&<button disabled={busy} onClick={()=>{if(window.confirm('Nonaktifkan sesi ini?'))send({action:'deactivate',id:s.id});}}>Nonaktifkan</button>}</p>)}<form className="booking-work-form booking-guided-schedule" noValidate onSubmit={submit}><p>Sesi digunakan untuk layanan bersama. Jadwal harus berada dalam jam operasional dan tidak bertabrakan dengan blokir atau sesi lain.</p><label>Layanan bersama<select value={serviceId} onChange={e=>setServiceId(e.target.value)} required><option value="">Pilih</option>{services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>{shared&&<><label>Mulai ({t.timezone})<input name="start" type="datetime-local" required/></label><label>Selesai<input name="end" type="datetime-local" required/></label><small>Durasi {service.duration_min}–{service.duration_max} menit · kelipatan {service.duration_step} menit. Jeda sebelum {service.buffer_before} menit, sesudah {service.buffer_after} menit.</small><label>Kapasitas<input name="capacity" type="number" min={service.min_participants} max={data.resources.find(r=>r.id===shared.resource_id)?.capacity} required/><small>Jumlah kursi yang dapat dipesan pada sesi ini, minimal {service.min_participants} peserta.</small></label>{groups.filter(([,rows])=>!rows.some(r=>r.resource_id===shared.resource_id)).map(([k,rows])=><label key={k}>{k}<select name={k}><option value="">Otomatis</option>{rows.map(r=><option key={r.resource_id} value={r.resource_id}>{data.resources.find(x=>x.id===r.resource_id)?.name}</option>)}</select></label>)}<button disabled={busy}>Buat sesi</button></>}{msg&&<p className={msg==='Sesi tersimpan'?'booking-calendar-zone':'booking-service-error'} role={msg==='Sesi tersimpan'?'status':'alert'}>{msg}</p>}</form></section>;}
