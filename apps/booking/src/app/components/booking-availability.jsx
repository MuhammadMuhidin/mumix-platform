'use client';
import {useEffect,useState} from 'react';
import {monthCells,moveMonth} from '../../domain/public-booking-slots.mjs';
import {friendlyError} from '../../domain/visible-polling.mjs';
export function useAvailabilityPreview(endpoint,action,payload,enabled,retry=0){
 const key=enabled&&payload?JSON.stringify(payload):'';
 const [result,setResult]=useState(null),[generation,setGeneration]=useState(0);
 useEffect(()=>{if(!key)return;const refresh=()=>{if(!document.hidden)setGeneration(v=>v+1);};const timer=setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[key]);
 useEffect(()=>{
  if(!key)return;const ctl=new AbortController();
  const timer=setTimeout(async()=>{try{const res=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,data:JSON.parse(key)}),signal:ctl.signal});const data=await res.json();if(!res.ok)throw Error(data.error||'Ketersediaan belum dapat diperiksa.');if(!ctl.signal.aborted)setResult({key,retry,generation,data});}catch(e){if(!ctl.signal.aborted)setResult({key,retry,generation,error:friendlyError(e)});}},200);
  return()=>{clearTimeout(timer);ctl.abort();};
 },[key,endpoint,action,retry,generation]);
 const current=result?.key===key&&result.retry===retry&&result.generation===generation?result:null;
 return {data:current?.data,error:current?.error,checking:!!key&&!current};
}
export function BookingDateCalendar({month,setMonth,date,first,last,availability,preview=false,onSelect,onRetry,disabled=false}){
 const label=new Date(month+'-01T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',month:'long',year:'numeric'});
 return <div className="booking-availability-calendar">
  <div className="booking-availability-nav"><button type="button" aria-label="Bulan sebelumnya" disabled={month<=first.slice(0,7)} onClick={()=>setMonth(moveMonth(month,-1))}>‹</button><strong aria-live="polite">{label}</strong><button type="button" aria-label="Bulan berikutnya" disabled={month>=last.slice(0,7)} onClick={()=>setMonth(moveMonth(month,1))}>›</button></div>
  <div className="booking-availability-days" aria-busy={availability.checking}>{['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(d=><span key={d}>{d}</span>)}{monthCells(month).map(d=>{if(d.slice(0,7)!==month)return <span key={d} aria-hidden="true"/>;const valid=d>=first&&d<=last,available=preview?valid:availability.data?.[d]===true,off=disabled||!valid||!available;return <button key={d} type="button" disabled={off} aria-pressed={!off&&date===d} aria-label={d+(off?', tidak tersedia':', tersedia')} onClick={()=>onSelect(d)}>{Number(d.slice(-2))}</button>;})}</div>
  {availability.checking?<small role="status">Memeriksa tanggal tersedia…</small>:availability.error?<div role="alert"><small>{availability.error}</small> <button type="button" onClick={onRetry}>Coba lagi</button></div>:<small>Abu-abu: tanggal tidak tersedia.</small>}
 </div>;
}
