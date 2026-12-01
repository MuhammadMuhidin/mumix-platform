'use client';
import {useEffect,useState} from 'react';
import {Empty,Notice} from './work-ui';
import {calendarWeek,overlapsDay} from '../../domain/workspace-dates.mjs';
export default function ScheduleCalendar({data,kind}){
 const zone=data.tenant.timezone, [anchor,setAnchor]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
 const days=calendarWeek(anchor),[result,setResult]=useState(null),[error,setError]=useState('');
 const refreshKey=JSON.stringify(kind==='sessions'?data.sessions:data.blocks);
 useEffect(()=>{const controller=new AbortController();const load=async()=>{try{const r=await fetch('/api/catalog?calendar='+encodeURIComponent(anchor)+'&kind='+kind,{cache:'no-store',signal:controller.signal}),j=await r.json();if(!r.ok)throw Error(j.error);if(!controller.signal.aborted){setResult({anchor,kind,refreshKey,...j});setError('');}}catch(e){if(!controller.signal.aborted)setError(e.message);}};load();return()=>controller.abort();},[anchor,kind,refreshKey]);
 const current=result?.anchor===anchor&&result.kind===kind&&result.refreshKey===refreshKey,entries=current?result.entries:[];
 const title=item=>kind==='sessions'?(data.services.find(s=>s.id===item.service_id)?.name||'Sesi'):(item.reason||'Blok jadwal');
 const move=n=>{const d=new Date(anchor+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n*7);setError('');setAnchor(d.toISOString().slice(0,10));};
 const fmt=x=>new Date(x).toLocaleString('id-ID',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
 return <section className="booking-work-panel"><h2>Kalender {kind==='sessions'?'sesi':'blok jadwal'}</h2><div className="booking-work-toolbar"><button type="button" className="booking-work-secondary" onClick={()=>move(-1)}>Minggu sebelumnya</button><label>Pilih tanggal<input type="date" value={anchor} onChange={e=>{if(e.target.value){setError('');setAnchor(e.target.value);}}}/></label><button type="button" className="booking-work-secondary" onClick={()=>move(1)}>Minggu berikutnya</button></div><p>Zona waktu: {zone}. Menampilkan jadwal dalam minggu yang dipilih.</p><Notice message={error}/>{current&&result.truncated&&<p>Lebih dari 1.000 jadwal. Hanya 1.000 jadwal pertama ditampilkan.</p>}{!current&&!error&&<p role="status">Memuat kalender…</p>}{current&&<div className="calendar">{days.map(day=>{const items=entries.filter(x=>overlapsDay(x.starts_at,x.ends_at,day,zone));return <article key={day}><strong>{new Date(day+'T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',weekday:'long',day:'numeric',month:'short'})}</strong>{!items.length?<Empty>Tidak ada jadwal</Empty>:items.map(x=><div className="booking-work-card" key={x.id}><strong>{title(x)}</strong><small>{fmt(x.starts_at)} – {fmt(x.ends_at)}</small>{kind==='sessions'&&<small>{x.capacity} peserta · {x.active?'Aktif':'Nonaktif'}</small>}</div>)}</article>;})}</div>}</section>;
}
