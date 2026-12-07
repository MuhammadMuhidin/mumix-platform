'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {PolicyRows} from './reservation-terms';
import {durationText,reservationTerms} from '../../domain/reservation-policy.mjs';

function TermsDialog({service,tenant,quote,preview,refresh,onQuote,onClose,onAccept,accent}){
 const dialog=useRef(null),id=useId(),[state,setState]=useState(()=>({data:preview?quote??{}:null,error:'',loading:!preview})),[retry,setRetry]=useState(0);
 const loaders=useRef({refresh,onQuote});
 useEffect(()=>{loaders.current={refresh,onQuote};},[refresh,onQuote]);
 useEffect(()=>{const d=dialog.current,previous=document.activeElement;d.showModal();return()=>{if(d.open)d.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
 useEffect(()=>{if(preview)return;const ctl=new AbortController();loaders.current.refresh(ctl.signal).then(q=>{if(ctl.signal.aborted)return;loaders.current.onQuote(q);setState({data:q,error:'',loading:false});}).catch(()=>{if(!ctl.signal.aborted)setState({data:null,error:'Ketentuan belum dapat dimuat. Coba lagi.',loading:false});});return()=>ctl.abort();},[retry,preview]);
 const q=state.data,policy=q?.policy??service,total=q?.total??service.price,upfront=q?.upfront??0,rules=q?.rules??tenant,mode=q?.paymentMode??service.paymentMode,confirmation=q?.confirmation??service.confirmation,settle=q?.settleBefore??service.settleBefore;
 const rows=q?[
 ...reservationTerms(policy,total),
 ...(policy.reschedule?.enabled&&policy.reschedule?.maxChanges>0?[['Konfirmasi ubah jadwal',policy.reschedule.confirmation==='auto'?'Otomatis jika syarat terpenuhi.':'Persetujuan petugas.']]:[]),
 ['Konfirmasi',upfront>0?'Setelah bukti pembayaran diterima.':confirmation==='manual'?'Persetujuan petugas.':'Otomatis.'],
 ...(Number(total)>0?[['Pembayaran',mode==='prepaid'?'Lunas di muka':mode==='deposit'?'Uang muka':'Bayar di tempat'],...(upfront>0&&Number.isFinite(rules.holdMinutes)?[['Batas pembayaran',durationText(rules.holdMinutes)]]:[]),...(Number(total)>upfront?[['Pelunasan',settle==='checkin'?'Sebelum check-in':'Sebelum selesai']]:[])]:[]),
 ...(Number.isFinite(rules.earlyMinutes)?[['Check-in paling awal',durationText(rules.earlyMinutes)+' sebelum jadwal']]:[]),
 ...(Number.isFinite(rules.lateMinutes)?[['Toleransi terlambat',durationText(rules.lateMinutes)]]:[]),
 ...(Number.isFinite(rules.leadMin)?[['Reservasi paling lambat',durationText(rules.leadMin)+' sebelum jadwal']]:[]),
 ...(Number.isFinite(rules.leadMax)?[['Reservasi paling jauh',durationText(rules.leadMax)]]:[]),
 ...(q.autoComplete!=null?[['Penyelesaian',q.autoComplete?'Otomatis setelah jadwal berakhir, jika sudah check-in dan lunas.':'Diselesaikan oleh petugas.']]:[])
 ]:[];
 return <dialog ref={dialog} className="booking-consent-dialog" style={accent?/** @type {import('react').CSSProperties & {'--booking-consent-accent': string}} */ ({'--booking-consent-accent':accent}):undefined} aria-labelledby={id} onCancel={e=>{e.preventDefault();e.stopPropagation();onClose();}}>
  <header><h2 id={id}>Syarat dan ketentuan</h2><p>{service.name}</p></header>
  <div className="booking-consent-dialog-content">{state.loading?<p role="status">Memuat ketentuan terbaru…</p>:state.error?<><p role="alert">{state.error}</p><button type="button" className="booking-consent-secondary" onClick={()=>{setState({data:null,error:'',loading:true});setRetry(n=>n+1);}}>Coba lagi</button></>:<PolicyRows rows={rows}/>}</div>
  <footer data-approval={Boolean(onAccept)}><button type="button" onClick={onClose}>Tutup</button>{onAccept&&<button type="button" disabled={state.loading||Boolean(state.error)||!q} onClick={onAccept}>Setuju</button>}</footer>
 </dialog>;
}
export default function ReservationConsent({checked,disabled,onChange,service,tenant,quote,preview=false,internal=false,accent=undefined,refresh,onQuote}){
 const [open,setOpen]=useState(false),id=useId();
 return <div className="booking-reservation-consent"><input id={id} type="checkbox" required checked={checked} disabled={disabled} onChange={e=>{if(internal||!e.target.checked)onChange(e.target.checked);else setOpen(true);}} aria-label={internal?'Pengunjung menyetujui syarat dan ketentuan':'Saya menyetujui syarat dan ketentuan'}/><span>{internal?<><label htmlFor={id}>Pengunjung menyetujui</label>{' '}<button type="button" className="booking-consent-link" disabled={disabled} onClick={()=>setOpen(true)}>syarat dan ketentuan</button>.</>:<label htmlFor={id}>Saya menyetujui syarat dan ketentuan.</label>}</span>{open&&<TermsDialog service={service} tenant={tenant} quote={quote} preview={preview} accent={accent} refresh={refresh} onQuote={onQuote} onClose={()=>setOpen(false)} onAccept={internal?undefined:()=>{onChange(true);setOpen(false);}}/>}</div>;
}
