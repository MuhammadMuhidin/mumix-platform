'use client';
import {useEffect,useState} from 'react';
import {calendarWeek,overlapsDay} from '../../domain/workspace-dates.mjs';
import {calendarDay} from '../../domain/operating-calendar.mjs';
import PageSkeleton from '../components/page-skeleton';
export default function ScheduleCalendar({data}){
 const zone=data.tenant.timezone,[anchor,setAnchor]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
 const days=calendarWeek(anchor),week=days[0],[result,setResult]=useState(null),[error,setError]=useState('');
 const refreshKey=JSON.stringify([data.sessions,data.blocks,data.tenant.config.schedule,zone]);
 useEffect(()=>{
  const controller=new AbortController();
  async function load(){
   try{
    const [blocks,sessions]=await Promise.all(['blocks','sessions'].map(async kind=>{const r=await fetch('/api/catalog?calendar='+encodeURIComponent(week)+'&kind='+kind,{cache:'no-store',signal:controller.signal});const j=await r.json();if(!r.ok)throw Error(j.error);return j;}));
    if(!controller.signal.aborted){setResult({week,refreshKey,blocks:blocks.entries,sessions:sessions.entries,truncated:blocks.truncated||sessions.truncated});setError('');}
   }catch(e){if(!controller.signal.aborted)setError(e.message);}
  }load();return()=>controller.abort();
 },[week,refreshKey]);
 const current=result?.week===days[0]&&result.refreshKey===refreshKey;
 const move=n=>{const d=new Date(anchor+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n*7);setError('');setAnchor(d.toISOString().slice(0,10));};
 const dateLabel=d=>new Date(d+'T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',weekday:'long',day:'numeric',month:'short'});
 const fmt=x=>new Date(x).toLocaleString('id-ID',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
 const hour=x=>new Date(x).toLocaleTimeString('id-ID',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).replace('.',':');
 return <section className="booking-work-panel booking-schedule-calendar"><h2>Kalender operasional</h2><p className="booking-calendar-zone">Jam usaha, blokir, dan sesi dalam satu kalender. <a href="/dashboard?bagian=usaha">Atur jam operasional</a>.</p>
 <div className="booking-calendar-controls"><label>Pilih tanggal<input type="date" value={anchor} onChange={e=>{if(e.target.value){setError('');setAnchor(e.target.value);}}}/></label><div className="booking-calendar-navigation"><button type="button" className="booking-work-secondary" aria-label="Minggu sebelumnya" onClick={()=>move(-1)}>‹</button><strong>{days[0].split('-').reverse().join('/')} – {days[6].split('-').reverse().join('/')}</strong><button type="button" className="booking-work-secondary" aria-label="Minggu berikutnya" onClick={()=>move(1)}>›</button></div></div><p className="booking-calendar-zone">Zona waktu: {zone}</p>
 {error&&<p className="booking-service-error" role="alert">{error}</p>}{!current&&!error&&<PageSkeleton variant="list" compact/>}{current&&<>{result.truncated&&<p role="status">Kalender hanya menampilkan 1.000 entri pertama per jenis; status hari mungkin belum lengkap.</p>}<div className="booking-calendar-strip" role="group" aria-label="Pilih hari pada kalender">{days.map(day=>{const blocks=result.blocks.filter(x=>overlapsDay(x.starts_at,x.ends_at,day,zone)),sessions=result.sessions.filter(x=>overlapsDay(x.starts_at,x.ends_at,day,zone));const {status}=calendarDay(day,data.tenant,blocks);return <button type="button" key={day} aria-pressed={day===anchor} aria-label={dateLabel(day)+', '+status+(blocks.length?', '+blocks.length+' blokir':'')+(sessions.length?', '+sessions.length+' sesi':'')} onClick={()=>setAnchor(day)} data-status={status} data-blocked={blocks.length>0}><small>{new Date(day+'T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',weekday:'short'})}</small><strong>{Number(day.slice(-2))}</strong><span aria-hidden="true"/></button>;})}</div><div className="booking-integrated-calendar booking-calendar-selected">{[anchor].map(day=>{
 const blocks=result.blocks.filter(x=>overlapsDay(x.starts_at,x.ends_at,day,zone)),sessions=result.sessions.filter(x=>overlapsDay(x.starts_at,x.ends_at,day,zone));
 const {windows,status}=calendarDay(day,data.tenant,blocks);
 return <article key={day} data-selected={day===anchor}><div className="booking-calendar-day-head"><strong>{dateLabel(day)}</strong><span className="booking-calendar-status" data-status={status}>{status}</span></div><small>{windows.length?windows.map(([a,b])=>hour(a)+'–'+(hour(b)==='00:00'?'24:00':hour(b))).join(' · '):'Tidak beroperasi'}</small>
 {blocks.map(x=><div className="booking-calendar-event" data-kind="block" key={'b'+x.id}><strong>{x.reason||'Blok jadwal'}</strong><small>{x.resource_id?(data.resources.find(r=>r.id===x.resource_id)?.name||'Fasilitas tertentu'):'Seluruh usaha'}</small><small>{fmt(x.starts_at)} – {fmt(x.ends_at)}</small></div>)}
 {sessions.map(x=><div className="booking-calendar-event" data-kind="session" key={'s'+x.id}><strong>{data.services.find(s=>s.id===x.service_id)?.name||'Sesi'}</strong><small>{fmt(x.starts_at)} – {fmt(x.ends_at)}</small><small>{x.capacity} peserta · {x.active?'Aktif':'Nonaktif'}</small></div>)}
 {!blocks.length&&!sessions.length&&<p className="booking-calendar-empty">Tidak ada blokir atau sesi.</p>}</article>;
 })}</div></>}</section>;
}
