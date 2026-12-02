'use client';
import {useEffect,useState} from 'react';
import {overlapsDay} from '../../domain/workspace-dates.mjs';
import {monthCells,moveMonth} from '../../domain/public-booking-slots.mjs';
import {calendarDay,calendarPresentation} from '../../domain/operating-calendar.mjs';
import {friendlyError} from '../../domain/visible-polling.mjs';
import PageSkeleton from '../components/page-skeleton';

const todayIn=zone=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dateLabel=day=>new Date(day+'T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'});
const weekdays=['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
const legend=[['closed','Tutup'],['blocked','Diblokir penuh'],['partial','Blokir sebagian / sumber daya'],['session','Ada sesi']];
export default function ScheduleCalendar({data}){
 const zone=data.tenant.timezone,[anchor,setAnchor]=useState(()=>todayIn(zone));
 const month=anchor.slice(0,7),today=todayIn(zone),[result,setResult]=useState(null),[retry,setRetry]=useState(0);
 const refreshKey=JSON.stringify([data.sessions,data.blocks,data.tenant.config.schedule,zone]);
 const key=JSON.stringify([month,refreshKey,retry]);
 useEffect(()=>{
  const controller=new AbortController();
  async function load(){
   try{
    const [blocks,sessions]=await Promise.all(['blocks','sessions'].map(async kind=>{
     const params=new URLSearchParams({calendar:month+'-01',kind,period:'month'});
     const r=await fetch('/api/catalog?'+params,{cache:'no-store',signal:controller.signal});
     const j=await r.json();
     if(!r.ok)throw Error(j.error||'Kalender belum dapat dimuat.');
     return j;
    }));
    if(!controller.signal.aborted)setResult({key,blocks:blocks.entries,sessions:sessions.entries,truncated:blocks.truncated||sessions.truncated});
   }catch(e){if(!controller.signal.aborted)setResult({key,error:friendlyError(e)});}
  }
  load();return()=>controller.abort();
 },[month,key]);
 const current=result?.key===key?result:null;
 const ready=Boolean(current&&!current.error);
 const details=day=>{
  const blocks=ready?current.blocks.filter(x=>overlapsDay(x.starts_at,x.ends_at,day,zone)):[];
  const sessions=ready?current.sessions.filter(x=>overlapsDay(x.starts_at,x.ends_at,day,zone)):[];
  const {status,windows}=calendarDay(day,data.tenant,blocks);
  return {blocks,sessions,status,windows,...calendarPresentation(status,blocks,sessions,ready&&!current.truncated)};
 };
 const selected=details(anchor);
 const monthLabel=new Date(month+'-01T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',month:'long',year:'numeric'});
 const fmt=x=>new Date(x).toLocaleString('id-ID',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
 const hour=x=>new Date(x).toLocaleTimeString('id-ID',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).replace('.',':');
 const move=n=>setAnchor(moveMonth(month,n)+'-01');
 return <section className="booking-work-panel booking-schedule-calendar booking-operating-month">
  <div className="booking-operating-heading"><h2>Kalender operasional</h2><button type="button" className="booking-work-secondary booking-operating-today" onClick={()=>setAnchor(today)}>Hari ini</button></div>
  <div className="booking-availability-calendar booking-operating-grid">
   <div className="booking-availability-nav"><button type="button" aria-label="Bulan sebelumnya" onClick={()=>move(-1)}>‹</button><strong aria-live="polite">{monthLabel}</strong><button type="button" aria-label="Bulan berikutnya" onClick={()=>move(1)}>›</button></div>
   <div className="booking-availability-days" role="group" aria-label="Pilih tanggal kalender operasional" aria-busy={!current}>
    {weekdays.map(day=><span key={day}>{day}</span>)}
    {monthCells(month).map(day=>{
     if(day.slice(0,7)!==month)return <span key={day} aria-hidden="true"/>;
     const {tone,hasSessions,label,blocks,sessions}=details(day);
     return <button type="button" key={day} aria-pressed={day===anchor} aria-current={day===today?'date':undefined} aria-label={dateLabel(day)+', '+(ready?label:'Status belum dimuat')+(ready&&blocks.length?', '+blocks.length+' blokir':'')+(ready&&sessions.length?', '+sessions.length+' sesi':'')} data-tone={tone} data-session={hasSessions} onClick={()=>setAnchor(day)}>{Number(day.slice(-2))}</button>;
    })}
   </div>
   <div className="booking-operating-legend">{legend.map(([tone,label])=><span key={tone}><span aria-hidden="true" className="booking-operating-swatch" data-tone={tone}/>{label}</span>)}</div>
   <p className="booking-calendar-zone">Zona waktu: {zone}</p>
  </div>
  {current?.error&&<div className="booking-operating-error" role="alert"><p>{current.error}</p><button type="button" className="booking-work-secondary" onClick={()=>setRetry(n=>n+1)}>Coba lagi</button></div>}
  {!current&&<PageSkeleton variant="list" compact/>}
  {ready&&<>
   {current.truncated&&<p role="status" className="booking-calendar-zone">Batas 1.000 entri per jenis tercapai. Data bulan ini belum lengkap; status tanggal tidak dipastikan.</p>}
   <div className="booking-integrated-calendar booking-calendar-selected"><article>
    <div className="booking-calendar-day-head"><strong>{dateLabel(anchor)}</strong><span className="booking-calendar-status" data-status={current.truncated?'Belum lengkap':selected.status}>{current.truncated?'Belum lengkap':selected.status}</span></div>
    <small>{selected.windows.length?selected.windows.map(([a,b])=>hour(a)+'–'+(hour(b)==='00:00'?'24:00':hour(b))).join(' · '):'Tidak beroperasi'}</small>
    {selected.blocks.map(x=><div className="booking-calendar-event" data-kind="block" key={'b'+x.id}><strong>{x.reason||'Blok jadwal'}</strong><small>{x.resource_id?(data.resources.find(r=>r.id===x.resource_id)?.name||'Fasilitas tertentu'):'Seluruh usaha'}</small><small>{fmt(x.starts_at)} – {fmt(x.ends_at)}</small></div>)}
    {selected.sessions.map(x=><div className="booking-calendar-event" data-kind="session" key={'s'+x.id}><strong>{data.services.find(s=>s.id===x.service_id)?.name||'Sesi'}</strong><small>{fmt(x.starts_at)} – {fmt(x.ends_at)}</small><small>{x.capacity} peserta · {x.active?'Aktif':'Nonaktif'}</small></div>)}
    {!selected.blocks.length&&!selected.sessions.length&&<p className="booking-calendar-empty">{current.truncated?'Tidak ada entri pada data yang dimuat.':'Tidak ada blokir atau sesi.'}</p>}
   </article></div>
  </>}
  <a className="booking-operating-settings" href="/dashboard?bagian=usaha">Atur jam operasional</a>
 </section>;
}
