'use client';
import {useEffect,useId,useRef,useState} from 'react';
export function Modal({title,children,onClose,busy=false,hideClose=false,className=''}){
 const dialog=useRef(null),id=useId();
 useEffect(()=>{const d=dialog.current,previous=document.activeElement;d.showModal();return()=>{if(d.open)d.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
 return <dialog ref={dialog} className={'booking-work-modal '+className} aria-labelledby={id} onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><div className="booking-work-modal-body"><header><h2 id={id}>{title}</h2>{!hideClose&&<button type="button" className="booking-work-secondary" disabled={busy} onClick={onClose}>Tutup</button>}</header>{children}</div></dialog>;
}
export function Empty({children}){return <div className="booking-work-empty"><span aria-hidden="true"><WorkIcon name="calendar"/></span><p>{children}</p></div>;}
export function Notice({message,success=false,onDismiss}){
 const dismiss=useRef(onDismiss);
 useEffect(()=>{dismiss.current=onDismiss;},[onDismiss]);
 useEffect(()=>{if(!message||!success)return;const timer=window.setTimeout(()=>dismiss.current?.(),5000);return()=>clearTimeout(timer);},[message,success]);
 return message?<div className={'booking-work-notice booking-work-toast '+(success?'is-success':'is-error')}><span role={success?'status':'alert'}>{message}</span><button type="button" aria-label="Tutup notifikasi" onClick={onDismiss}>×</button></div>:null;
}
const glyphs={calendar:'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16',clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 5v5l3 2',check:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m-5 10 3 3 7-7',plus:'M12 5v14M5 12h14',qr:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7',chevron:'m9 5 7 7-7 7',users:'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21v-2a7 7 0 0 1 14 0v2M16 4a4 4 0 0 1 0 7M17 14a5 5 0 0 1 5 5v2',room:'M4 21V3h16v18M2 21h20M9 21V11h6v10',link:'M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2',copy:'M8 8h12v13H8zM16 8V3H3v13h5',wallet:'M3 5h18v14H3zM15 10h6v4h-6z',image:'M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M15 8h.01',chart:'M4 3v18h17M8 17v-5m5 5V8m5 9V5',globe:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20',settings:'M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4'};
export function WorkIcon({name}){return <svg className="booking-work-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={glyphs[name]||glyphs.calendar}/></svg>;}
export function Status({children,active,status}){return <span className="booking-work-status" data-active={active} data-status={status}>{children}</span>;}
export function Stats({items}){return <div className="booking-work-stats">{items.map(([label,value,icon,tone])=><article key={label} data-tone={tone}>{icon&&<span className="booking-stat-icon"><WorkIcon name={icon}/></span>}<strong>{value}</strong><small>{label}</small></article>)}</div>;}
export function Tabs({items,value,onChange}){return <div className="booking-work-tabs" role="group" aria-label="Pilihan tampilan">{items.map(([key,label])=><button type="button" key={key} aria-pressed={value===key} onClick={()=>onChange(key)}>{label}</button>)}</div>;}
export function CreateModal({title,label,children,busy=false}){const [open,setOpen]=useState(false);return <><button type="button" onClick={()=>setOpen(true)}>{label}</button>{open&&<Modal title={title} busy={busy} onClose={()=>setOpen(false)}>{children}</Modal>}</>;}

/** Booking-local confirmation content, also usable inside an existing detail dialog. */
export function Confirmation({intent,busy=false,error='',onCancel,onConfirm,heading=true}){
 const cancel=useRef(null);
 const request=intent.impact?JSON.stringify(intent.impact):'';
 const [check,setCheck]=useState(null),[retry,setRetry]=useState(0),[continuity,setContinuity]=useState(null);
 useEffect(()=>{if(!request)return;const ctl=new AbortController(),{endpoint,body}=JSON.parse(request);fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,preview:true}),signal:ctl.signal}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error||'Dampak belum dapat diperiksa');if(!['ALLOW','WARN','BLOCK'].includes(j.decision))throw Error('Respons pemeriksaan tidak valid');if(!ctl.signal.aborted)setCheck({request,impact:j});}).catch(e=>{if(!ctl.signal.aborted)setCheck({request,error:e.message||'Pemeriksaan gagal'});});return()=>ctl.abort();},[request,retry]);
 const current=check?.request===request?check:null,impact=current?.impact,blocked=impact?.decision==='BLOCK',requiresContinuity=Boolean(impact?.requiresPaymentContinuity),continuityChecked=continuity?.request===request&&continuity?.checked===true,ready=!request||Boolean(impact&&!blocked&&(!requiresContinuity||continuityChecked));
 useEffect(()=>{cancel.current?.focus();},[intent.title]);
 return <div className="booking-confirmation" data-danger={Boolean(intent.danger)} aria-busy={busy}>
  <div className="booking-confirmation-heading"><span className="booking-confirmation-icon"><WorkIcon name={intent.icon||'check'}/></span>{heading&&<h3>{intent.title}</h3>}<p>{intent.description}</p></div>
  {intent.rows?.length>0&&<dl className="booking-confirmation-facts">{intent.rows.map(([label,value],i)=><div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
  {intent.note&&<p className="booking-confirmation-note">{intent.note}</p>}
  {request&&!current&&<p role="status">Memeriksa dampak tindakan…</p>}
  {current?.error&&<div role="alert" className="booking-confirmation-error">{current.error} <button type="button" className="booking-work-secondary" onClick={()=>{setCheck(null);setRetry(x=>x+1);}}>Coba lagi</button></div>}
  {impact&&<section aria-label="Dampak tindakan"><strong>{blocked?'Tindakan tidak dapat dilanjutkan':impact.decision==='WARN'?'Perhatikan dampak tindakan':'Tidak ada kendala terdeteksi'}</strong>{impact.facts?.length>0&&<dl className="booking-confirmation-facts">{impact.facts.map(f=><div key={f.label}><dt>{f.label}</dt><dd>{f.count}{f.names?.length>0&&<small style={{display:'block'}}>{f.names.join(', ')}{f.count>f.names.length?' dan lainnya':''}</small>}</dd></div>)}</dl>}{impact.blocks.map(s=><p key={s} className="booking-confirmation-error">{s}</p>)}{impact.warnings.map(s=><p key={s} className="booking-confirmation-note">{s}</p>)}</section>}
  {requiresContinuity&&!blocked&&<label className="booking-checkbox"><input type="checkbox" checked={continuityChecked} disabled={busy} onChange={e=>setContinuity({request,checked:e.target.checked})}/> Rekening atau QRIS lama tetap dapat menerima pembayaran sampai reservasi terkait selesai.</label>}
  {error&&<p role="alert" className="booking-confirmation-error">{error}</p>}
  <div className="booking-confirmation-actions"><button ref={cancel} type="button" className="booking-work-secondary" disabled={busy} onClick={onCancel}>{blocked?'Tutup':'Batal'}</button>{!blocked&&<button type="button" className="booking-confirm-submit" disabled={busy||!ready} onClick={()=>onConfirm(continuityChecked)}>{busy?'Memproses…':intent.label}</button>}</div>
 </div>;
}
export function ConfirmDialog({intent,busy,error,onCancel,onConfirm}){return <Modal title={intent.title} className="booking-confirm-modal" hideClose busy={busy} onClose={onCancel}><Confirmation intent={intent} busy={busy} error={error} onCancel={onCancel} onConfirm={onConfirm} heading={false}/></Modal>;}
export function masterConfirmation(kind,item){
 const type={resource:'sumber daya',service:'layanan',method:'metode pembayaran'}[kind],label=item.active?'Nonaktifkan':'Aktifkan kembali';
 return {impact:{endpoint:'/api/catalog',body:{action:'master_state',data:{kind,id:item.id,operation:item.active?'deactivate':'activate'}}},title:label+' '+type+'?',label:label+' '+type,danger:item.active,icon:kind==='method'?'wallet':kind==='resource'?'room':'calendar',description:item.active?'Data tidak dihapus. '+(kind==='method'?'Metode tidak ditawarkan pada reservasi baru.':'Item tidak tersedia untuk reservasi baru.'):'Item akan kembali tersedia jika seluruh ketentuan usaha terpenuhi.',rows:[[type[0].toUpperCase()+type.slice(1),item.name||item.label],['Status saat ini',item.active?'Aktif':'Nonaktif'],['Status baru',item.active?'Nonaktif':'Aktif']],note:item.active&&kind!=='method'?'Sistem menolak penonaktifan jika masih ada reservasi atau sesi aktif yang terkait.':undefined};
}
