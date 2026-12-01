'use client';
import {useState} from 'react';
import {Empty} from './work-ui';
import {calendarWeek,overlapsDay} from '../../domain/workspace-dates.mjs';
export default function ScheduleCalendar({data,kind}){
 const zone=data.tenant.timezone, [anchor,setAnchor]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
 const days=calendarWeek(anchor),entries=kind==='sessions'?data.sessions:data.blocks;
 const title=item=>kind==='sessions'?(data.services.find(s=>s.id===item.service_id)?.name||'Sesi'):(item.reason||'Blok jadwal');
 const move=n=>{const d=new Date(anchor+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n*7);setAnchor(d.toISOString().slice(0,10));};
 const fmt=x=>new Date(x).toLocaleString('id-ID',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
 return <section className="booking-work-panel"><h2>Kalender {kind==='sessions'?'sesi':'blok jadwal'}</h2><div className="booking-work-toolbar"><button type="button" className="booking-work-secondary" onClick={()=>move(-1)}>Minggu sebelumnya</button><label>Pilih tanggal<input type="date" value={anchor} onChange={e=>{if(e.target.value)setAnchor(e.target.value);}}/></label><button type="button" className="booking-work-secondary" onClick={()=>move(1)}>Minggu berikutnya</button></div><p>Zona waktu: {zone}. Menampilkan jadwal yang belum berakhir.</p><div className="calendar">{days.map(day=>{const items=entries.filter(x=>overlapsDay(x.starts_at,x.ends_at,day,zone));return <article key={day}><strong>{new Date(day+'T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',weekday:'long',day:'numeric',month:'short'})}</strong>{!items.length?<Empty>Tidak ada jadwal</Empty>:items.map(x=><div className="booking-work-card" key={x.id}><strong>{title(x)}</strong><small>{fmt(x.starts_at)} – {fmt(x.ends_at)}</small>{kind==='sessions'&&<small>{x.capacity} peserta · {x.active?'Aktif':'Nonaktif'}</small>}</div>)}</article>;})}</div></section>;
}
