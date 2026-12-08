// @ts-nocheck
'use client';
import {friendlyError} from '../../domain/visible-polling.mjs';
import {useState,useRef} from 'react';
import {Confirmation} from '../dashboard/work-ui';
import {BookingDateCalendar,useAvailabilityPreview} from './booking-availability';
import {dateBounds,durationOptions,durationLabel,slotCandidates} from '../../domain/manual-reservation.mjs';
import {timeError} from '../../domain/public-booking-slots.mjs';

export default function ChangeForm({data,send,endpoint,onBack}){
 const s=data.service,t=data.tenant;
 const [now, setNow] = useState(() => Date.now());
 useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(id); }, []);
 const [bounds] = useState(() => dateBounds(t, now));
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[pending,setPending]=useState(null);
 const [date,setDate]=useState(bounds.first),[month,setMonth]=useState(bounds.first.slice(0,7)),[duration,setDuration]=useState(s?.min??1);
 const [selected,setSelected]=useState({}),[chosen,setChosen]=useState(''),[custom,setCustom]=useState(''),[page,setPage]=useState(0),[retry,setRetry]=useState(0);
 const key=useRef(null),lock=useRef(false);
 const shared=Boolean(s?.groups.some(g=>g.kind==='shared')),groups=Object.entries(Object.groupBy(s?.groups??[],g=>g.key));
 const ready=Boolean(s)&&(shared||!groups.some(([k,opts])=>opts[0].selection==='manual'&&!selected[k]));
 const dates=useAvailabilityPreview(endpoint,'dates',ready?{month,duration,selected:shared?{}:selected}:null,ready&&!pending,retry);
 const candidates=ready?slotCandidates(s,t,{date,duration,participants:data.participants,selected},now,custom):[];
 if(custom&&!shared)candidates.sort((a,b)=>Number(b.key===custom)-Number(a.key===custom));
 const pages=Math.max(1,Math.ceil(candidates.length/12)),visiblePage=Math.min(page,pages-1),shown=candidates.slice(visiblePage*12,(visiblePage+1)*12);
 const ranges=shown.map(({range:{start,end,selected,sessionId}})=>({start,end,selected,sessionId}));
 const slots=useAvailabilityPreview(endpoint,'slots',ranges.length?ranges:null,ready&&!pending&&ranges.length>0,retry);
 const index=shown.findIndex(c=>c.key===chosen),active=index>=0&&slots.data?.[index]?.available===true?shown[index]:null;
 const fmt=v=>new Date(v).toLocaleString('id-ID',{timeZone:t.timezone});
 const clock=v=>new Date(v).toLocaleTimeString('id-ID',{timeZone:t.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function reset(){setChosen('');setPage(0);setMessage('');key.current=null;}
 function changeDate(d){reset();setDate(d);setCustom('');}
 function submit(e){
  e.preventDefault();if(lock.current||pending||!active)return;
  const {start,end,selected,sessionId}=active.range;
  key.current??=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
  setPending({start,end,sessionId,selected,key:key.current});setMessage('');
 }
 async function confirm(){if(lock.current||!pending)return;lock.current=true;setBusy(true);setMessage('');try{
  const result=await send(pending);setPending(null);reset();setRetry(n=>n+1);setMessage(result.status==='approved'?'Perubahan dikonfirmasi':'Pengajuan tercatat. Jadwal lama tetap berlaku hingga disetujui. Selisih: Rp'+Number(result.extra||0).toLocaleString('id-ID'));
 }catch(e){setMessage(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 if(!s)return <p>Layanan tidak tersedia untuk perubahan jadwal.</p>;
 const durations=durationOptions(s);
 return <><form className="booking-private-form booking-precision-change-form booking-confirm-content" hidden={Boolean(pending)} onSubmit={submit}>
 <h3>Ajukan perubahan jadwal</h3><p>Jadwal lama tetap terkunci. Jika ada selisih, operator harus memverifikasi pembayaran sebelum perubahan disetujui.</p>
 {data.current&&<dl className="booking-private-details"><div><dt>Jadwal saat ini</dt><dd>{fmt(data.current.start)} – {fmt(data.current.end)}</dd></div></dl>}
 {!shared&&<><label>Durasi<select value={duration} onChange={e=>{reset();setDuration(Number(e.target.value));}}>{durations.map(n=><option key={n} value={n}>{durationLabel(n)}</option>)}</select></label>
 {groups.map(([k,opts])=>opts[0].selection==='auto'?null:<label key={k}>{k}<select value={selected[k]||''} onChange={e=>{reset();const value=e.target.value;setSelected(v=>{const n={...v};if(value)n[k]=value;else delete n[k];return n;});}} required={opts[0].selection==='manual'}><option value="">{opts[0].selection==='manual'?'Pilih fasilitas':'Siapa saja yang tersedia'}</option>{opts.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>)}</>}
 <fieldset className="booking-precision-change-fieldset"><legend>Pilih tanggal</legend><BookingDateCalendar month={month} setMonth={setMonth} date={date} first={bounds.first} last={bounds.last} availability={dates} disabled={!ready} onRetry={()=>setRetry(n=>n+1)} onSelect={changeDate}/>{!ready&&<small>Pilih fasilitas terlebih dahulu.</small>}</fieldset>
 <fieldset className="booking-precision-change-fieldset"><legend>{shared?'Pilih sesi':'Pilih jam'}</legend>
 {!shared&&ready&&<details><summary>Pilih jam lain</summary><label>Jam yang ingin diperiksa<input type="time" value={custom} onChange={e=>{reset();setCustom(e.target.value);}}/></label>{custom&&timeError(date,custom,duration,t,s,now)&&<p role="alert">{timeError(date,custom,duration,t,s,now)}</p>}</details>}
 <div className="booking-precision-change-slots" aria-busy={slots.checking}>{shown.map((c,i)=>{const available=slots.data?.[i]?.available===true;return <button key={c.key} type="button" data-session={shared?'true':undefined} disabled={!available} aria-pressed={available&&chosen===c.key} onClick={()=>{setChosen(c.key);setMessage('');key.current=null;}}><strong>{clock(c.range.start)}{shared?' – '+clock(c.range.end):''}</strong><small>{slots.checking?'Memeriksa…':available?'Tersedia':'Tidak tersedia'}</small></button>;})}</div>
 {slots.error&&<p role="alert">{slots.error} <button type="button" className="booking-private-secondary" onClick={()=>setRetry(n=>n+1)}>Coba lagi</button></p>}
 {ready&&!candidates.length&&<small>Tidak ada pilihan jadwal pada tanggal ini.</small>}
 {pages>1&&<div className="booking-availability-pages"><button type="button" className="booking-private-secondary" disabled={!visiblePage} onClick={()=>{setChosen('');setPage(visiblePage-1);}}>Sebelumnya</button><small>{visiblePage+1} / {pages}</small><button type="button" className="booking-private-secondary" disabled={visiblePage>=pages-1} onClick={()=>{setChosen('');setPage(visiblePage+1);}}>Berikutnya</button></div>}
 </fieldset>
 <div className="booking-precision-private-actions"><button type="button" className="booking-private-secondary" disabled={busy} onClick={onBack}>Kembali</button><button disabled={busy||!active||slots.checking}>Tinjau perubahan</button></div><p role="status">{message}</p></form>
 {pending&&<Confirmation intent={{title:'Ajukan perubahan jadwal?',label:'Ajukan perubahan',icon:'calendar',description:'Jadwal lama tetap berlaku sampai perubahan disetujui. Ketersediaan dan selisih biaya diperiksa oleh sistem saat pengajuan.',rows:[['Mulai baru',fmt(pending.start)],['Selesai baru',fmt(pending.end)],['Durasi',durationLabel(Math.round((Date.parse(pending.end)-Date.parse(pending.start))/60000))]]}} busy={busy} error={message} onCancel={()=>{setPending(null);setMessage('');setRetry(n=>n+1);}} onConfirm={confirm}/>}</>;
}
