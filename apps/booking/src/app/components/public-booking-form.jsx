'use client';
import {useEffect,useRef,useState} from 'react';
import Asset from './asset';
import {addDate,localDate,localStart,fitsOperatingHours,suggestedTimes} from '../../domain/public-booking-slots.mjs';
import {normalizePhone,validateAnswers} from '../../domain/availability.mjs';
const rupiah=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
const fmt=(x,tz)=>new Date(x).toLocaleString('id-ID',{timeZone:tz,dateStyle:'medium',timeStyle:'short'});
const dayLabel=date=>new Date(date+'T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'});
const minute=60000;
const blank={name:'',phone:'',answers:{},methodId:'',consent:false};
function secureKey(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');}
function initial(s){return {serviceId:s?.id??'',date:'',time:'',duration:s?.min??1,participants:s?.minParticipants??1,sessionId:'',selected:{}};}
async function call(endpoint,action,data,signal){
 const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,data}),signal});
 const j=await res.json();if(!res.ok){const e=Error(j.error||'Permintaan gagal');e.status=res.status;throw e;}return j;
}
export default function PublicBookingForm({data,endpoint,preview=false}){
 const {tenant,services,methods,accepting}=data;
 const [selection,setSelection]=useState(()=>initial(services[0])),[visitor,setVisitor]=useState(blank),[step,setStep]=useState(1),[quote,setQuote]=useState(null),[retry,setRetry]=useState(0),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[result,setResult]=useState(null),[uncertain,setUncertain]=useState(false),[now,setNow]=useState(()=>Date.now());
 const lock=useRef(false),attempt=useRef(null),heading=useRef(null);
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(id);},[]);
 const s=services.find(x=>x.id===selection.serviceId),groups=s?Object.entries(Object.groupBy(s.groups,r=>r.key)):[],shared=s?.groups.some(r=>r.kind==='shared');
 const today=localDate(now+Math.max(0,tenant.leadMin??0)*minute,tenant.timezone),lastDate=localDate(now+(tenant.leadMax??525600)*minute,tenant.timezone);
 const date=selection.date||today;
 const session=shared?s.sessions.find(x=>x.id===selection.sessionId):null;
 const candidate=!!s&&(shared?!!session&&session.capacity>=selection.participants&&Date.parse(session.starts_at)>=now+(tenant.leadMin??0)*minute&&Date.parse(session.starts_at)<=now+(tenant.leadMax??525600)*minute:
  fitsOperatingHours(date,selection.time,selection.duration,tenant,s,now)&&groups.every(([k,choices])=>choices[0].selection!=='manual'||!!selection.selected[k]));
 const participantsValid=!!s&&Number.isInteger(selection.participants)&&selection.participants>=s.minParticipants&&selection.participants<=s.maxParticipants;
 const range=candidate&&participantsValid?{serviceId:s.id,start:shared?new Date(session.starts_at).toISOString():new Date(localStart(date,selection.time,tenant.timezone)).toISOString(),end:shared?new Date(session.ends_at).toISOString():new Date(localStart(date,selection.time,tenant.timezone)+selection.duration*minute).toISOString(),participants:selection.participants,selected:shared?{}:selection.selected,sessionId:shared?session.id:null}:null;
 const rangeKey=range?JSON.stringify(range):'';
 const estimate=quote?.key===rangeKey&&quote.retry===retry?quote.data:null;
 const quoteError=quote?.key===rangeKey&&quote.retry===retry?quote.error:'';
 const checking=!!rangeKey&&!preview&&!estimate&&!quoteError;
 useEffect(()=>{
  if(preview||!accepting||!rangeKey)return;
  const controller=new AbortController();
  const id=setTimeout(async()=>{try{const q=await call(endpoint,'quote',JSON.parse(rangeKey),controller.signal);if(!controller.signal.aborted)setQuote({key:rangeKey,retry,data:q});}
   catch(e){if(!controller.signal.aborted)setQuote({key:rangeKey,retry,error:e.message||'Ketersediaan gagal diperiksa'});}},400);
  return()=>{clearTimeout(id);controller.abort();};
 },[endpoint,rangeKey,retry,preview,accepting]);
 const assetUrl=id=>preview?'/api/assets?id='+id:'/api/public/'+encodeURIComponent(tenant.slug)+'/asset/'+id;
 function go(next){setStep(next);setMsg('');requestAnimationFrame(()=>heading.current?.scrollIntoView({behavior:'auto',block:'start'}));}
 function update(patch){if(Object.entries(patch).every(([k,v])=>JSON.stringify(selection[k])===JSON.stringify(v)))return;setSelection(old=>({...old,...patch}));setQuote(null);setRetry(v=>v+1);setMsg('');setVisitor(old=>({...old,methodId:'',consent:false}));attempt.current=null;}
 function service(id){if(id===selection.serviceId)return;setSelection(initial(services.find(x=>x.id===id)));setQuote(null);setRetry(v=>v+1);setVisitor(blank);setMsg('');attempt.current=null;}
 function editVisitor(patch){setVisitor(old=>({...old,...patch,consent:false}));setMsg('');}
 function advance(e){e.preventDefault();if(step===1){if(!range||(!preview&&!estimate))return;go(2);return;}
  if(step===2){if(!range||(!preview&&!estimate)){go(1);setMsg('Jadwal perlu diperiksa kembali.');return;}try{normalizePhone(visitor.phone);validateAnswers(s.fields,visitor.answers);if(!visitor.name.trim())throw Error('Nama wajib diisi');go(3);}catch(e){setMsg(e.message==='INVALID_PHONE'?'Masukkan nomor WhatsApp Indonesia yang valid.':e.message==='REQUIRED_ANSWER'||e.message==='INVALID_ANSWER'?'Periksa kembali data tambahan yang wajib diisi.':e.message);}}
 }
 async function submit(e){
  e.preventDefault();if(preview||lock.current||!visitor.consent)return;
  if(!uncertain&&(!range||!estimate)){setMsg('Periksa ulang jadwal dan harga.');return;}
  if(!uncertain&&estimate.upfront>0&&!methods.some(m=>m.id===visitor.methodId)){setMsg('Pilih metode pembayaran.');return;}
  const payload=uncertain?attempt.current?.payload:{...range,quoteHash:estimate.quoteHash,customerName:visitor.name.trim(),phone:visitor.phone,answers:visitor.answers,methodId:estimate.upfront>0?visitor.methodId:null};
  if(!payload)return;
  const signature=JSON.stringify(payload);if(attempt.current?.signature!==signature)attempt.current={signature,payload,key:secureKey()};
  lock.current=true;setBusy(true);setMsg('');
  try{const b=await call(endpoint,'book',{...attempt.current.payload,key:attempt.current.key});setResult(b);setUncertain(false);}
  catch(e){if(e.status&&e.status<500&&!uncertain){setMsg(e.message);if(e.status===409){setQuote(null);setRetry(v=>v+1);setStep(1);}}else{setUncertain(true);setMsg('Status pengajuan belum dapat dipastikan. Coba lagi dengan tombol yang sama; jangan buat pengajuan baru.');}}
  finally{lock.current=false;setBusy(false);}
 }
 const cover=tenant.assets?.find(x=>x.purpose==='cover'),logo=tenant.assets?.find(x=>x.purpose==='logo');
 const times=s&&!shared?suggestedTimes(date,selection.duration,tenant,s,now):[];
 const upcoming=Array.from({length:7},(_,i)=>addDate(date<today?today:date,i)).filter(d=>d<=lastDate);
 const accent=/^#[0-9a-fA-F]{6}$/.test(tenant.accent||'')?tenant.accent:'#7856b8';
 const summary=<dl className="booking-public-summary"><div><dt>Layanan</dt><dd>{s?.name}</dd></div>{range&&<><div><dt>Jadwal</dt><dd>{fmt(range.start,tenant.timezone)} – {fmt(range.end,tenant.timezone)}</dd></div><div><dt>Peserta</dt><dd>{range.participants}</dd></div></>}{estimate&&<><div><dt>Total biaya</dt><dd>{rupiah(estimate.total)}</dd></div><div><dt>Pembayaran awal</dt><dd>{rupiah(estimate.upfront)}</dd></div></>}{preview&&<div><dt>Harga final</dt><dd>Pratinjau saja</dd></div>}</dl>;
 if(result)return <section className="booking-public-success"><h1>Reservasi tercatat</h1><p>Simpan tautan privat ini. Siapa pun yang memilikinya dapat membuka reservasi.</p><a className="button" href={'/status/'+result.token}>Lihat status reservasi</a><button type="button" onClick={()=>navigator.clipboard.writeText(location.origin+'/status/'+result.token).then(()=>setMsg('Tautan disalin')).catch(()=>setMsg('Salin tautan secara manual'))}>Salin tautan</button><p role="status">{msg}</p></section>;
 return <div className="booking-public-flow" style={{'--booking-tenant-accent':accent}}>
  <section className="booking-public-hero">{cover&&<div className="booking-public-cover"><Asset src={assetUrl(cover.id)} label="Foto sampul" width={1000} height={300}/></div>}<div className="booking-public-identity">{logo&&<Asset src={assetUrl(logo.id)} label="Logo" width={72} height={72}/>}<div><small>Reservasi online</small><h1>{tenant.name}</h1></div></div>{tenant.description&&<p>{tenant.description}</p>}{tenant.address&&<p>{tenant.address}</p>}{tenant.maps&&<a href={tenant.maps} rel="noreferrer">Lihat lokasi</a>}{tenant.contact&&<p>{tenant.contact}</p>}</section>
  {!accepting?<section>Reservasi baru sementara tidak tersedia.</section>:!s?<section>Belum ada layanan tersedia.</section>:<>
  <ol className="booking-public-progress" aria-label="Tahapan reservasi">{['Jadwal','Data pengunjung','Konfirmasi'].map((label,i)=><li key={label} aria-current={step===i+1?'step':undefined} data-done={step>i+1}><span>{step>i+1?'✓':i+1}</span>{label}</li>)}</ol>
  <div className="booking-public-grid"><section className="booking-public-step" ref={heading}>
   <form onSubmit={step===3?submit:advance}>
    {step===1&&<><h2>Pilih layanan dan jadwal</h2><fieldset><legend>Layanan</legend><div className="booking-public-services">{services.map(x=><button key={x.id} type="button" className="booking-public-choice" aria-pressed={s.id===x.id} onClick={()=>service(x.id)}>{x.assetId&&<Asset src={assetUrl(x.assetId)} label={x.name}/>}<span><strong>{x.name}</strong>{x.description&&<small>{x.description}</small>}<b>{rupiah(x.price)} / {x.pricing==='hour'?'jam':'sesi'}{x.perParticipant?' / peserta':''}</b></span></button>)}</div></fieldset>
    {shared?<fieldset><legend>Pilih sesi</legend><div className="booking-public-slots">{s.sessions.map(ss=><button key={ss.id} type="button" className="booking-public-choice" aria-pressed={selection.sessionId===ss.id} disabled={ss.capacity<selection.participants||Date.parse(ss.starts_at)<now+(tenant.leadMin??0)*minute||Date.parse(ss.starts_at)>now+(tenant.leadMax??525600)*minute} onClick={()=>update({sessionId:ss.id})}>{fmt(ss.starts_at,tenant.timezone)} – {fmt(ss.ends_at,tenant.timezone)}</button>)}</div>{!s.sessions.length&&<p>Belum ada sesi terjadwal.</p>}</fieldset>:<>
    <label>Durasi (menit)<input type="number" min={s.min} max={s.max} step={s.step} value={selection.duration||''} required onChange={e=>update({duration:Number(e.target.value),time:''})}/></label>
    <fieldset><legend>Pilih tanggal</legend><div className="booking-public-dates">{upcoming.map(d=><button type="button" key={d} className="booking-public-choice" aria-pressed={d===date} onClick={()=>update({date:d,time:''})}>{dayLabel(d)}</button>)}</div><label>Kalender lengkap<input type="date" min={today} max={lastDate} value={date} required onChange={e=>update({date:e.target.value,time:''})}/></label></fieldset>
    <fieldset><legend>Jam dalam jadwal operasional</legend><small>Slot di bawah mengikuti jam buka. Ketersediaan aktual diperiksa setelah memilih jam.</small><div className="booking-public-slots">{times.map(t=><button type="button" className="booking-public-choice" aria-pressed={selection.time===t} key={t} onClick={()=>update({date,time:t})}>{t}</button>)}</div>{!times.length&&<p>Tidak ada pilihan jam yang sesuai. Coba tanggal atau durasi lain.</p>}<label>Atau pilih jam lain<input type="time" value={selection.time} onChange={e=>update({date,time:e.target.value})} required/></label>{selection.time&&!fitsOperatingHours(date,selection.time,selection.duration,tenant,s,now)&&<p className="booking-public-error" role="alert">Jam ini di luar jadwal operasional atau batas pengajuan.</p>}</fieldset>
    {groups.filter(([,choices])=>choices[0].selection!=='auto').map(([k,choices])=><label key={k}>Pilihan {k}<select value={selection.selected[k]||''} required={choices[0].selection==='manual'} onChange={e=>{const selected={...selection.selected};if(e.target.value)selected[k]=e.target.value;else delete selected[k];update({selected});}}><option value="">{choices[0].selection==='manual'?'Pilih fasilitas':'Siapa saja yang tersedia'}</option>{choices.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>)}</>}
    <fieldset><legend>Jumlah peserta</legend><div className="booking-public-counter"><button type="button" aria-label="Kurangi peserta" disabled={selection.participants<=s.minParticipants} onClick={()=>update({participants:Math.max(s.minParticipants,selection.participants-1)})}>−</button><input aria-label="Jumlah peserta" type="number" min={s.minParticipants} max={s.maxParticipants} value={selection.participants||''} required onChange={e=>update({participants:Number(e.target.value)})}/><button type="button" aria-label="Tambah peserta" disabled={selection.participants>=s.maxParticipants} onClick={()=>update({participants:Math.min(s.maxParticipants,selection.participants+1)})}>+</button></div></fieldset>
    {checking&&<p className="booking-public-checking" role="status">Memeriksa ketersediaan dan harga…</p>}{quoteError&&<div className="booking-public-error" role="alert"><p>{quoteError}</p><button type="button" className="booking-public-secondary" onClick={()=>{setQuote(null);setRetry(v=>v+1);}}>Periksa ulang</button></div>}{estimate&&<p className="booking-public-available" role="status">Jadwal tersedia. Harga telah diperiksa.</p>}{preview&&<p>Pratinjau: tidak memeriksa ketersediaan atau membuat reservasi nyata.</p>}
    </>}
    {step===2&&<><h2>Data pengunjung</h2><label>Nama<input autoComplete="name" value={visitor.name} maxLength={150} required onChange={e=>editVisitor({name:e.target.value})}/></label><label>Nomor WhatsApp<input type="tel" autoComplete="tel" inputMode="tel" maxLength={40} value={visitor.phone} required onChange={e=>editVisitor({phone:e.target.value})}/></label>{s.fields.map(f=><label key={f.key}>{f.label}{f.type==='choice'?<select value={visitor.answers[f.key]??''} required={f.required} onChange={e=>editVisitor({answers:{...visitor.answers,[f.key]:e.target.value}})}><option value="">Pilih</option>{f.options.map(o=><option key={o}>{o}</option>)}</select>:f.type==='long_text'?<textarea value={visitor.answers[f.key]??''} maxLength={2000} required={f.required} onChange={e=>editVisitor({answers:{...visitor.answers,[f.key]:e.target.value}})}/>:<input value={visitor.answers[f.key]??''} type={f.type==='number'?'number':'text'} maxLength={300} required={f.required} onChange={e=>editVisitor({answers:{...visitor.answers,[f.key]:f.type==='number'&&e.target.value!==''?Number(e.target.value):e.target.value}})}/>}</label>)}</>}
    {step===3&&<><h2>Konfirmasi reservasi</h2>{summary}<dl className="booking-public-summary"><div><dt>Nama</dt><dd>{visitor.name}</dd></div><div><dt>WhatsApp</dt><dd>{visitor.phone}</dd></div>{s.fields.filter(f=>visitor.answers[f.key]!==undefined&&visitor.answers[f.key]!=='').map(f=><div key={f.key}><dt>{f.label}</dt><dd>{String(visitor.answers[f.key])}</dd></div>)}</dl>
    {estimate?.upfront>0&&<label>Metode pembayaran<select value={visitor.methodId} required disabled={busy||uncertain} onChange={e=>editVisitor({methodId:e.target.value})}><option value="">Pilih metode</option>{methods.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>}
    <details className="booking-public-terms"><summary>Ketentuan reservasi</summary><p>Konfirmasi: {s.confirmation==='auto'?'otomatis setelah syarat pembayaran terpenuhi':'persetujuan operator'}. Pelunasan di tempat {s.settleBefore==='checkin'?'sebelum check-in':'sebelum selesai'}.</p><p>Refund: {s.refundRules.length?s.refundRules.map(r=>r.minMinutes+' menit sebelumnya: '+r.percent+'%').join('; '):'Tidak ada refund'}. Pembatalan mengikuti status pembayaran.</p><p>{s.reschedule.enabled?'Perubahan jadwal maksimal '+s.reschedule.maxChanges+' kali, diajukan paling lambat '+s.reschedule.cutoffMinutes+' menit sebelum jadwal.':'Perubahan jadwal tidak tersedia.'}</p></details><label className="booking-public-consent"><input type="checkbox" checked={visitor.consent} required disabled={busy||uncertain} onChange={e=>setVisitor(old=>({...old,consent:e.target.checked}))}/>Saya menyetujui ketentuan reservasi.</label></>}
    {step>1&&!uncertain&&(!range||(!preview&&!estimate))&&<p className="booking-public-error" role="alert">Jadwal atau harga perlu diperiksa kembali. Kembali ke tahap jadwal.</p>}{msg&&<p className="booking-public-error" role="alert">{msg}</p>}
    <div className="booking-public-actions"><div><small>{estimate?'Total biaya':'Harga final'}</small><strong>{estimate?rupiah(estimate.total):'—'}</strong></div><div className="booking-public-buttons">{step>1&&<button type="button" className="booking-public-secondary" disabled={busy||uncertain} onClick={()=>go(step-1)}>Kembali</button>}<button type="submit" disabled={busy||(step===1&&(!range||(!preview&&!estimate)))||(step===3&&(preview||!visitor.consent||(!uncertain&&(!range||!estimate))))}>{busy?'Memproses…':step===3?(uncertain?'Coba lagi':'Ajukan reservasi'):'Lanjutkan'}</button></div></div>
   </form>
  </section><aside className="booking-public-aside"><h2>Ringkasan reservasi</h2>{summary}<p>Jadwal dan harga diperiksa kembali saat pengajuan.</p></aside></div></>}
 </div>;
}
