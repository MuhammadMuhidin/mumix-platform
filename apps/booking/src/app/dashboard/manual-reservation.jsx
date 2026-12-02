'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Modal,Confirmation,WorkIcon} from './work-ui';
import ReservationTerms from '../components/reservation-terms';
import {BookingDateCalendar,useAvailabilityPreview} from '../components/booking-availability';
import {bookingError,dateError,timeError,participantError,localDate} from '../../domain/public-booking-slots.mjs';
import {normalizePhone,validateAnswers} from '../../domain/availability.mjs';
import {durationLabel,durationOptions,initialSelection,dateBounds,slotCandidates,minute} from '../../domain/manual-reservation.mjs';
import {friendlyError,responseJson} from '../../domain/visible-polling.mjs';
const blank={name:'',phone:'',answers:{},methodId:'',consent:false};
const money=n=>Number(n).toLocaleString('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0});
const clock=(v,tz)=>new Date(v).toLocaleTimeString('id-ID',{timeZone:tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dateLabel=(v,tz)=>new Date(v).toLocaleDateString('id-ID',{timeZone:tz,weekday:'long',day:'numeric',month:'short',year:'numeric'});
const secureKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
async function request(action,data,signal){return responseJson(await fetch('/api/operator',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,data}),signal}));}
const PAGE=12;
export default function ManualReservation({initialDate,onClose,onCreated}){
 const [catalog,setCatalog]=useState(null),[loadError,setLoadError]=useState(''),[loadRetry,setLoadRetry]=useState(0),[selection,setSelection]=useState(null),[visitor,setVisitor]=useState(blank),[step,setStep]=useState(1),[page,setPage]=useState(0),[custom,setCustom]=useState(''),[slot,setSlot]=useState(null),[checks,setChecks]=useState(null),[retry,setRetry]=useState(0),[now,setNow]=useState(()=>Date.now()),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[discard,setDiscard]=useState(false),[dirty,setDirty]=useState(false),[msg,setMsg]=useState(''),[calendarMonth,setCalendarMonth]=useState('');
 const attempt=useRef(null),lock=useRef(false),heading=useRef(null);
 useEffect(()=>{const ctl=new AbortController();fetch('/api/operator',{cache:'no-store',signal:ctl.signal}).then(responseJson).then(d=>{if(ctl.signal.aborted)return;const bounds=dateBounds(d.tenant,Date.now()),date=initialDate>=bounds.first&&initialDate<=bounds.last?initialDate:bounds.first;setCatalog(d);setSelection(initialSelection(d.services.length===1?d.services[0]:null,date));setLoadError('');}).catch(e=>{if(!ctl.signal.aborted)setLoadError(friendlyError(e));});return()=>ctl.abort();},[initialDate,loadRetry]);
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(id);},[]);
 const tenant=catalog?.tenant,s=catalog?.services.find(x=>x.id===selection?.serviceId),shared=s?.groups.some(r=>r.kind==='shared'),groups=s?Object.entries(Object.groupBy(s.groups,r=>r.key)):[];
 const bounds=tenant?dateBounds(tenant,now):null;
 const candidates=useMemo(()=>{const list=s&&selection?slotCandidates(s,tenant,selection,now,custom):[];if(custom&&!shared)list.sort((a,b)=>Number(b.key===custom)-Number(a.key===custom));return list;},[s,tenant,selection,now,custom,shared]);
 const pages=Math.max(1,Math.ceil(candidates.length/PAGE)),shownPage=Math.min(page,pages-1);
 const pageSlots=candidates.slice(shownPage*PAGE,(shownPage+1)*PAGE);
 const checkKey=pageSlots.length?JSON.stringify(pageSlots.map(x=>x.range)):'';
 const current=checks?.key===checkKey&&checks.retry===retry?checks:null;
 const checking=Boolean(checkKey&&!current);
 const month=calendarMonth||selection?.date?.slice(0,7)||bounds?.first.slice(0,7)||'';
 const dateReady=!!s&&!!selection&&!participantError(selection.participants,s)&&(shared||!groups.some(([k,choices])=>choices[0].selection==='manual'&&!selection.selected[k]));
 const dates=useAvailabilityPreview('/api/operator','dates',dateReady?{serviceId:s.id,month,duration:selection.duration,participants:selection.participants,selected:shared?{}:selection.selected}:null,dateReady&&step===1&&catalog?.accepting,retry);
 useEffect(()=>{if(step!==1)return;const refresh=()=>{if(!document.hidden){setRetry(x=>x+1);setChecks(null);}};const id=setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(id);document.removeEventListener('visibilitychange',refresh);};},[step]);
 useEffect(()=>{if(!slot||!current?.data)return;const i=pageSlots.findIndex(c=>c.key===slot.key&&JSON.stringify(c.range)===JSON.stringify(slot.range));if(i>=0&&current.data[i]?.available===false){setSlot(null);setMsg('Jadwal yang dipilih sudah tidak tersedia. Pilih jadwal lain.');}},[slot,current,pageSlots]);
 useEffect(()=>{
  if(!checkKey||step!==1||!catalog?.accepting)return;
  const ctl=new AbortController();const timer=setTimeout(async()=>{try{const data=await request('slots',JSON.parse(checkKey),ctl.signal);if(!ctl.signal.aborted)setChecks({key:checkKey,retry,data});}catch(e){if(!ctl.signal.aborted)setChecks({key:checkKey,retry,error:friendlyError(e)});}},250);
  return()=>{clearTimeout(timer);ctl.abort();};
 },[checkKey,retry,step,catalog?.accepting]);
 function resetSlot(){setSlot(null);setChecks(null);setPage(0);setRetry(x=>x+1);setMsg('');setVisitor(v=>({...v,methodId:'',consent:false}));attempt.current=null;}
 function update(patch){setDirty(true);setSelection(v=>({...v,...patch}));resetSlot();}
 function chooseService(next){if(next.id===s?.id)return;setDirty(true);setSelection(initialSelection(next,selection.date));setVisitor(blank);setCustom('');resetSlot();}
 function changeDate(date){setCustom('');update({date});}
 function editVisitor(patch){setDirty(true);setVisitor(v=>({...v,...patch,consent:false}));setMsg('');}
 function go(next){setStep(next);setMsg('');if(next===1){setRetry(x=>x+1);setChecks(null);}requestAnimationFrame(()=>heading.current?.focus());}
 function close(){if(lock.current||uncertain)return;if(dirty)setDiscard(true);else onClose();}
 function selectSlot(candidate,quote){if(!quote?.available)return;setDirty(true);setSlot({...candidate,quote});setVisitor(v=>({...v,methodId:'',consent:false}));setMsg('');attempt.current=null;}
 async function next(e){e.preventDefault();if(lock.current)return;if(step===1){if(!slot||!candidates.some(c=>c.key===slot.key&&JSON.stringify(c.range)===JSON.stringify(slot.range))){setMsg('Pilih jadwal yang tersedia terlebih dahulu.');return;}lock.current=true;setBusy(true);setMsg('');try{const q=await request('quote',slot.range);setSlot({...slot,quote:q});go(2);}catch(e){setSlot(null);setChecks(null);setRetry(x=>x+1);setMsg(bookingError(friendlyError(e)));}finally{lock.current=false;setBusy(false);}return;}
  try{normalizePhone(visitor.phone);validateAnswers(s.fields,Object.fromEntries(Object.entries(visitor.answers).filter(([,value])=>value!=='')));if(!visitor.name.trim())throw Error('Nama pengunjung wajib diisi.');go(3);}catch(e){setMsg(bookingError(e.message));}}
 async function book(e){e.preventDefault();if(lock.current||!visitor.consent||!slot)return;if(!uncertain&&slot.quote.upfront>0&&!catalog.methods.some(m=>m.id===visitor.methodId)){setMsg('Pilih metode pembayaran.');return;}
  const payload=uncertain?attempt.current?.payload:{...slot.range,quoteHash:slot.quote.quoteHash,customerName:visitor.name.trim(),phone:visitor.phone,answers:Object.fromEntries(Object.entries(visitor.answers).filter(([,value])=>value!=='')),methodId:slot.quote.upfront>0?visitor.methodId:null,consent:true};
  if(!payload)return;const signature=JSON.stringify(payload);if(attempt.current?.signature!==signature)attempt.current={signature,payload,key:secureKey()};
  lock.current=true;setBusy(true);setMsg('');
  try{const b=await request('book',{...attempt.current.payload,key:attempt.current.key});setUncertain(false);void onCreated(b);}
  catch(e){if(e.status&&e.status<500&&!uncertain){setMsg(bookingError(e.message));if(e.status===409){setSlot(null);setStep(1);setChecks(null);setRetry(x=>x+1);attempt.current=null;}}else{setUncertain(true);setMsg('Hasil pengajuan belum dapat dipastikan. Gunakan Coba lagi untuk memeriksa pengajuan yang sama.');}}
  finally{lock.current=false;setBusy(false);}
 }
 const summary=slot&&s?<dl className="booking-manual-facts"><div><dt>Layanan</dt><dd>{s.name}</dd></div><div><dt>Jadwal</dt><dd>{dateLabel(slot.range.start,tenant.timezone)}<small>{clock(slot.range.start,tenant.timezone)} – {clock(slot.range.end,tenant.timezone)}{localDate(Date.parse(slot.range.start),tenant.timezone)!==localDate(Date.parse(slot.range.end),tenant.timezone)?' (hari berikutnya)':''}</small></dd></div><div><dt>Durasi</dt><dd>{durationLabel((Date.parse(slot.range.end)-Date.parse(slot.range.start))/minute)}</dd></div><div><dt>Peserta</dt><dd>{slot.range.participants}</dd></div>{Object.entries(slot.range.selected).map(([k,id])=><div key={k}><dt>{k}</dt><dd>{s.groups.find(g=>g.id===id)?.name}</dd></div>)}<div><dt>Pembayaran awal</dt><dd>{money(slot.quote.upfront)}</dd></div><div><dt>Sisa pembayaran</dt><dd>{money(slot.quote.total-slot.quote.upfront)}</dd></div></dl>:null;
 const dateProblem=s&&!shared?dateError(selection.date,tenant,now):'';
 const resourceMissing=!shared&&groups.some(([k,choices])=>choices[0].selection==='manual'&&!selection?.selected[k]);
 const peopleProblem=s?participantError(selection.participants,s):'';
 return <Modal title={discard?'Buang perubahan?':'Reservasi baru'} className="booking-manual-modal" hideClose={discard} busy={busy||uncertain} onClose={discard?()=>setDiscard(false):close}>
  {discard&&<Confirmation heading={false} intent={{title:'Buang perubahan?',label:'Buang perubahan',danger:true,icon:'calendar',description:'Reservasi belum dibuat. Data yang sudah diisi akan hilang.'}} onCancel={()=>setDiscard(false)} onConfirm={onClose}/>}
  <div hidden={discard} className="booking-manual-content">
  {!catalog||!selection?<div className="booking-manual-empty">{loadError?<><p role="alert">{loadError}</p><button type="button" onClick={()=>{setLoadError('');setLoadRetry(x=>x+1);}}>Coba lagi</button></>:<p role="status">Memuat layanan dan jadwal…</p>}<button type="button" className="booking-work-secondary" onClick={close}>Tutup</button></div>:!catalog.accepting||!catalog.services.length?<div className="booking-manual-empty"><p>{!catalog.accepting?'Reservasi baru sementara tidak tersedia.':'Belum ada layanan yang dapat dipesan.'}</p><button type="button" className="booking-work-secondary" onClick={close}>Tutup</button></div>:<>
   <ol className="booking-manual-progress" aria-label="Tahapan reservasi">{['Jadwal','Pengunjung','Konfirmasi'].map((label,i)=><li key={label} aria-current={step===i+1?'step':undefined} data-done={step>=i+1}><span>{step>i+1?'✓':i+1}</span>{label}</li>)}</ol>
   <form className="booking-manual-form" onSubmit={step===3?book:next}>
    <fieldset className="booking-manual-stage" disabled={busy||uncertain}>
    <h3 ref={heading} tabIndex={-1}>{['Pilih layanan dan jadwal','Data pengunjung','Periksa reservasi'][step-1]}</h3>
    {step===1&&<>
     <fieldset><legend>Layanan</legend><div className="booking-manual-services">{catalog.services.map(item=><button type="button" key={item.id} className="booking-manual-choice" aria-pressed={s?.id===item.id} onClick={()=>chooseService(item)}><span className="booking-manual-icon"><WorkIcon name="calendar"/></span><span><strong>{item.name}</strong><small>{money(item.price)} / {item.pricing==='hour'?'jam':'sesi'}{item.perParticipant?' / peserta':''}</small></span><span aria-hidden="true" className="booking-manual-dot"/></button>)}</div></fieldset>
     {s&&<>
     {!shared&&<fieldset><legend>Durasi</legend>{durationOptions(s).length===1?<p className="booking-manual-fixed">{durationLabel(s.min)}</p>:durationOptions(s).length<=8?<div className="booking-manual-options">{durationOptions(s).map(n=><button type="button" key={n} className="booking-manual-choice" aria-pressed={selection.duration===n} onClick={()=>update({duration:n})}>{durationLabel(n)}</button>)}</div>:<select aria-label="Durasi" value={selection.duration} onChange={e=>update({duration:Number(e.target.value)})}>{durationOptions(s).map(n=><option key={n} value={n}>{durationLabel(n)}</option>)}</select>}</fieldset>}
     {s.minParticipants!==s.maxParticipants&&<fieldset><legend>Jumlah peserta</legend><div className="booking-manual-counter"><button type="button" className="booking-work-secondary" aria-label="Kurangi peserta" disabled={selection.participants<=s.minParticipants} onClick={()=>update({participants:Math.max(s.minParticipants,selection.participants-1)})}>−</button><input aria-label="Jumlah peserta" type="number" min={s.minParticipants} max={s.maxParticipants} value={selection.participants||''} onChange={e=>update({participants:Number(e.target.value)})}/><button type="button" className="booking-work-secondary" aria-label="Tambah peserta" disabled={selection.participants>=s.maxParticipants} onClick={()=>update({participants:Math.min(s.maxParticipants,selection.participants+1)})}>+</button></div></fieldset>}
     {!shared&&groups.filter(([,choices])=>choices[0].selection!=='auto').map(([k,choices])=><fieldset key={k}><legend>{k}</legend><div className="booking-manual-options">{choices[0].selection==='either'&&<button type="button" className="booking-manual-choice" aria-pressed={!selection.selected[k]} onClick={()=>{const selected={...selection.selected};delete selected[k];update({selected});}}>Otomatis</button>}{choices.map(r=><button type="button" className="booking-manual-choice" key={r.id} aria-pressed={selection.selected[k]===r.id} onClick={()=>update({selected:{...selection.selected,[k]:r.id}})}>{r.name}</button>)}</div></fieldset>)}
     <fieldset><legend>Tanggal reservasi</legend><BookingDateCalendar month={month} setMonth={setCalendarMonth} date={selection.date} first={bounds.first} last={bounds.last} availability={dates} disabled={!dateReady} onRetry={()=>setRetry(x=>x+1)} onSelect={changeDate}/>{dates.data?.[selection.date]===false&&<small>Tanggal ini tidak memiliki jadwal yang tersedia. Pilih tanggal lain.</small>}{!dateReady&&<small>Lengkapi pilihan peserta dan fasilitas terlebih dahulu.</small>}</fieldset>
     {dateProblem&&<p role="alert" className="booking-manual-error">{dateProblem}</p>}{peopleProblem&&<p role="alert" className="booking-manual-error">{peopleProblem}</p>}
     {!shared&&!dateProblem&&!resourceMissing&&!peopleProblem&&<details className="booking-manual-custom"><summary>Pilih jam lain</summary><label>Jam mulai<input type="time" value={custom} onChange={e=>{setCustom(e.target.value);setDirty(true);resetSlot();}}/></label>{custom&&timeError(selection.date,custom,selection.duration,tenant,s,now)&&<p className="booking-manual-error" role="alert">{timeError(selection.date,custom,selection.duration,tenant,s,now)}</p>}</details>}
     <fieldset><legend>{shared?'Sesi terjadwal':'Pilihan jam'}</legend>{resourceMissing?<p className="booking-manual-hint">Pilih sumber daya yang diwajibkan terlebih dahulu.</p>:!candidates.length?<p className="booking-manual-hint">Tidak ada pilihan jadwal untuk tanggal dan ketentuan ini.</p>:<>
     <div className="booking-manual-slots" aria-busy={checking}>{pageSlots.map((c,i)=>{const q=current?.data?.[i];return <button key={c.key} type="button" className="booking-manual-choice" data-session={shared?'true':undefined} aria-pressed={!!q?.available&&slot?.key===c.key&&JSON.stringify(slot.range)===JSON.stringify(c.range)} disabled={!q?.available} onClick={()=>selectSlot(c,q)} title={q&&!q.available?bookingError(q.error):undefined}><strong>{shared?<><span>{clock(c.range.start,tenant.timezone)}</span><span>– {clock(c.range.end,tenant.timezone)}</span></>:clock(c.range.start,tenant.timezone)}</strong><small>{checking?'Memeriksa…':q?.available?'Tersedia':q?'Tidak tersedia':'Belum diperiksa'}</small></button>;})}</div>
     {current?.error&&<div role="alert" className="booking-manual-error">{current.error} <button type="button" className="booking-work-secondary" onClick={()=>{setChecks(null);setRetry(x=>x+1);}}>Coba lagi</button></div>}
     {pages>1&&<div className="booking-manual-page"><button type="button" className="booking-work-secondary" disabled={!shownPage} onClick={()=>setPage(shownPage-1)}>Sebelumnya</button><small>{shownPage+1} / {pages}</small><button type="button" className="booking-work-secondary" disabled={shownPage>=pages-1} onClick={()=>setPage(shownPage+1)}>Berikutnya</button></div>}
     {slot&&<p role="status" className="booking-manual-selected"><WorkIcon name="check"/> Dipilih: {clock(slot.range.start,tenant.timezone)} – {clock(slot.range.end,tenant.timezone)} · {money(slot.quote.total)}</p>}
     </>}</fieldset>
     </>}
    </>}
    {step===2&&<><label>Nama pengunjung<input autoComplete="name" maxLength={150} value={visitor.name} required onChange={e=>editVisitor({name:e.target.value})}/></label><label>Nomor WhatsApp<input type="tel" autoComplete="tel" inputMode="tel" maxLength={40} value={visitor.phone} required onChange={e=>editVisitor({phone:e.target.value})}/></label>{s.fields.map(f=><label key={f.key}>{f.label}{f.type==='choice'?<select required={f.required} value={visitor.answers[f.key]??''} onChange={e=>editVisitor({answers:{...visitor.answers,[f.key]:e.target.value}})}><option value="">Pilih</option>{f.options.map(o=><option key={o}>{o}</option>)}</select>:f.type==='long_text'?<textarea required={f.required} maxLength={2000} value={visitor.answers[f.key]??''} onChange={e=>editVisitor({answers:{...visitor.answers,[f.key]:e.target.value}})}/>:<input type={f.type==='number'?'number':'text'} required={f.required} maxLength={300} value={visitor.answers[f.key]??''} onChange={e=>editVisitor({answers:{...visitor.answers,[f.key]:f.type==='number'&&e.target.value!==''?Number(e.target.value):e.target.value}})}/>}</label>)}</>}
    {step===3&&<><div className="booking-manual-review">{summary}<dl className="booking-manual-facts"><div><dt>Pengunjung</dt><dd>{visitor.name}</dd></div><div><dt>WhatsApp</dt><dd>{visitor.phone}</dd></div>{s.fields.filter(f=>visitor.answers[f.key]!==undefined&&visitor.answers[f.key]!=='').map(f=><div key={f.key}><dt>{f.label}</dt><dd>{String(visitor.answers[f.key])}</dd></div>)}</dl></div>
     <p className="booking-manual-hint">{s.confirmation==='auto'?'Konfirmasi otomatis setelah syarat pembayaran terpenuhi.':'Reservasi menunggu persetujuan operator.'} {s.paymentMode==='onsite'?'Bayar di tempat.':s.paymentMode==='deposit'?'Pembayaran uang muka.':'Bayar penuh di muka.'}</p>
     {slot.quote.upfront>0&&<fieldset><legend>Metode pembayaran</legend><div className="booking-manual-options">{catalog.methods.map(m=><button type="button" key={m.id} disabled={busy||uncertain} className="booking-manual-choice" aria-pressed={visitor.methodId===m.id} onClick={()=>editVisitor({methodId:m.id})}>{m.label}</button>)}</div>{!catalog.methods.length&&<p role="alert">Belum ada metode pembayaran aktif.</p>}</fieldset>}
     <ReservationTerms policy={slot?.quote.policy??s} total={slot?.quote.total??s.price} review/>
     <label className="booking-manual-consent"><input type="checkbox" checked={visitor.consent} disabled={busy||uncertain} required onChange={e=>setVisitor(v=>({...v,consent:e.target.checked}))}/> Pengunjung menyetujui ketentuan reservasi.</label>
    </>}
    {msg&&<p role="alert" className="booking-manual-error">{msg}</p>}
    </fieldset>
    <div className="booking-manual-footer"><div><small>Total biaya</small><strong>{slot?money(slot.quote.total):'—'}</strong></div><div className="booking-manual-buttons"><button type="button" className="booking-work-secondary" disabled={busy||uncertain} onClick={step===1?close:()=>go(step-1)}>{step===1?'Batal':'Kembali'}</button><button type="submit" disabled={busy||(step===1&&(!slot||checking))||(step===3&&(!visitor.consent||(!uncertain&&slot.quote.upfront>0&&!visitor.methodId)))}>{busy?'Memproses…':step===3?(uncertain?'Coba lagi':'Buat reservasi'):'Lanjutkan'}</button></div></div>
   </form>
  </>}
  </div>
 </Modal>;
}
