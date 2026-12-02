'use client';
import PageSkeleton from '../../components/page-skeleton';
import {useCallback,useEffect,useRef,useState} from 'react';
import Proof from './proof';
import {visiblePolling,activeRead,readSignal,friendlyError} from '../../../domain/visible-polling.mjs';
import Changes from './changes';
import ReservationTerms from '../../components/reservation-terms';
import {ledgerDocumentTitle,ledgerDocumentKind} from '../../../domain/reservation-policy.mjs';
import RefundStatus from './refund-status';
import QR from '../../components/qr';
import Asset from '../../components/asset';
import {operationState} from '../../../domain/lifecycle-clock.mjs';
import {statusInfo,proofLabels,remainingPayment,statusSchedule,initialPaymentDue} from '../../../domain/private-status.mjs';
const money=n=>Number(n).toLocaleString('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0});
function Info({label,children}){return <div><dt>{label}</dt><dd>{children}</dd></div>;}
function Icon({kind}){return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind==='success'?<path d="m5 12 4 4L19 6"/>:kind==='warning'?<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>:kind==='danger'?<><circle cx="12" cy="12" r="9"/><path d="M12 7v5m0 4h.01"/></>:<><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8"/></>}</svg>;}
export default function Status({token}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[toast,setToast]=useState(null),[lastChecked,setLastChecked]=useState(null);
 const generation=useRef(0),inflight=useRef(null);
 const notify=useCallback((message,success)=>setToast({message,success}),[]);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),5000);return()=>clearTimeout(timer);},[toast]);
 const load=useCallback(async()=>{
  if(inflight.current||!activeRead())return;
  const controller=new AbortController(),request={controller};inflight.current=request;const id=++generation.current;
  try{
   const r=await fetch('/api/status/'+token,{cache:'no-store',signal:readSignal(controller)}),j=await r.json();
   if(id!==generation.current||controller.signal.aborted)return;
   if(!r.ok){
    if(r.status===404||r.status===401||r.status===403){setData(null);setLastChecked(null);}
    setError(j.error||'Status tidak dapat dimuat.');
    return;
   }
   setData(j);setLastChecked(Date.now());setError('');
  }catch(e){
   if(!controller.signal.aborted&&id===generation.current)setError(friendlyError(e,'Status tidak dapat dimuat.'));
  }finally{if(inflight.current===request)inflight.current=null;}
 },[token]);
 useEffect(()=>visiblePolling({run:load,cancel:()=>{generation.current++;inflight.current?.controller.abort();inflight.current=null;},document,window}),[load]);
 async function copy(value,label){try{await navigator.clipboard.writeText(value);notify(label+' berhasil disalin.',true);}catch{notify('Gagal menyalin '+label.toLowerCase()+'. Silakan salin secara manual.',false);}}
 const notification=toast&&<div className={'booking-private-toast '+(toast.success?'is-success':'is-error')}><Icon kind={toast.success?'success':'danger'}/><span role={toast.success?'status':'alert'}>{toast.message}</span><button type="button" aria-label="Tutup notifikasi" onClick={()=>setToast(null)}>×</button></div>;
 if(!data)return <>{error?<section className="booking-private-unavailable"><h1>Status tidak dapat dimuat</h1><p role="alert">{error}</p><p className="booking-private-muted">Sistem akan mencoba memuat kembali secara otomatis.</p></section>:<PageSkeleton variant="detail"/>}{notification}</>;
 const d=data,[label,tone,description]=statusInfo(d.status,d.flowVersion),schedule=statusSchedule(d.start,d.end,d.timezone),fmt=x=>new Date(x).toLocaleString('id-ID',{timeZone:d.timezone,dateStyle:'medium',timeStyle:'short'});
 const needsProof=['held','correction'].includes(d.status)&&initialPaymentDue(d.upfront,d.received-d.refunded)>0,showMethod=needsProof,activeDeadline=d.holdUntil&&['held','correction','approval_pending'].includes(d.status);
 const hasDocs=!!d.confirmedAt||d.payments.length>0;
 return <div className="booking-private-status">
 <section className="booking-private-heading"><div><small>Status reservasi privat</small><h1>{d.tenantName}</h1></div><div className="booking-private-sync" data-stale={Boolean(error)}><span><i aria-hidden="true"/>{error?'Pembaruan terganggu':'Diperbarui otomatis'}</span>{lastChecked!==null&&<small>Terakhir diperiksa {new Date(lastChecked).toLocaleTimeString('id-ID',{timeZone:d.timezone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).replaceAll('.',':')} ({({'Asia/Jakarta':'WIB','Asia/Pontianak':'WIB','Asia/Makassar':'WITA','Asia/Jayapura':'WIT'})[d.timezone]??d.timezone})</small>}</div></section>
 {error&&<p className="booking-private-error" role="alert">{error} Data yang ditampilkan mungkin belum terbaru. Sistem akan mencoba kembali secara otomatis.</p>}
 <section className="booking-private-banner" data-tone={tone}><span className="booking-private-symbol"><Icon kind={tone}/></span><div><h2>{d.flowVersion===2?label:operationState({...d,net:d.received-d.refunded}).label??label}</h2><p>{d.status==='confirmed'&&Date.parse(d.end)<=Date.now()?'Jadwal telah berakhir. Pengelola sedang menyelesaikan status reservasi.':description}</p>{d.status==='confirmed'&&<p>Toleransi keterlambatan: {Math.min(d.lateMinutes??15,Math.max(0,(Date.parse(d.end)-Date.parse(d.start))/60000))} menit. Keterlambatan tidak memperpanjang jadwal.</p>}{activeDeadline&&<p className="booking-private-deadline">Batas waktu: <strong>{fmt(d.holdUntil)}</strong></p>}</div></section>
 <div className="booking-private-grid">
 <div className="booking-private-column">
 <section className="booking-private-card"><h2>Detail reservasi</h2><div className="booking-private-service"><small>Layanan</small><h3>{d.service}</h3></div><div className="booking-private-schedule"><strong>{schedule.date}</strong><span>{schedule.time}</span></div><dl className="booking-private-details"><Info label="Pengunjung">{d.customerName}</Info><Info label="Jumlah peserta">{d.participants} peserta</Info>{d.allocations.length>0&&<Info label="Fasilitas">{d.allocations.map(x=>x.name).join(', ')}</Info>}<Info label="Nomor reservasi"><span className="booking-private-id">{d.id}</span><button type="button" className="booking-private-text-button" onClick={()=>copy(d.id,'Nomor reservasi')}>Salin nomor</button></Info></dl></section>
 {d.checkinCode&&<section className="booking-private-card booking-private-checkin"><h2>Kode check-in</h2><p>Tunjukkan QR ini kepada petugas saat tiba.</p><div className="booking-private-qr"><QR value={d.checkinCode} label="QR check-in"/></div><details><summary>Gunakan kode manual</summary><code>{d.checkinCode}</code><button type="button" className="booking-private-secondary" onClick={()=>copy(d.checkinCode,'Kode check-in')}>Salin kode</button></details></section>}
 <section className="booking-private-card"><h2>Dokumen</h2>{hasDocs?<div className="booking-private-documents">{d.confirmedAt&&<a href={'/api/status/'+token+'/document/booking'}>Bukti reservasi <span>PDF · Unduh</span></a>}{d.payments.map(p=><a key={p.id} href={'/api/status/'+token+'/document/'+p.id}>{ledgerDocumentTitle[p.documentKind??ledgerDocumentKind(p)]} · {money(p.amount)} <span>PDF · Unduh</span></a>)}</div>:<p className="booking-private-muted">Belum ada dokumen yang tersedia. Bukti reservasi tersedia setelah konfirmasi.</p>}</section>
 </div><div className="booking-private-column">
 {d.total>0&&<section className="booking-private-card"><h2>Pembayaran</h2><div className="booking-private-total"><small>Total reservasi</small><strong>{money(d.total)}</strong></div><dl className="booking-private-details">{d.upfront>0&&<Info label="Pembayaran awal">{money(d.upfront)}</Info>}<Info label="Sudah dibayar">{money(d.received)}</Info>{!['cancelled','rejected','expired','no_show'].includes(d.status)&&<Info label="Sisa biaya">{money(remainingPayment(d))}</Info>}{d.refunded>0&&<Info label="Pengembalian dana">{money(d.refunded)}</Info>}</dl>
 {d.upfront===0&&d.total>0&&<p className="booking-private-note">Tidak ada pembayaran awal. Pembayaran mengikuti ketentuan reservasi.</p>}
 {needsProof&&<p className="booking-private-note">Transfer hanya sesuai tagihan dan sebelum batas pembayaran. Jangan transfer ulang selama bukti sedang diverifikasi.</p>}
 {d.status==='proof_pending'&&<p className="booking-private-note">Bukti sedang diperiksa. Jangan melakukan pembayaran ulang sebelum pengelola memberi hasil verifikasi.</p>}
 {d.upfront>0&&['expired','cancelled','rejected','no_show','completed'].includes(d.status)&&<p className="booking-private-note">Jangan melakukan transfer untuk reservasi ini. Jika dana sudah terlanjur dikirim di luar tagihan, hubungi pengelola usaha.</p>}
 {showMethod&&d.method?.kind==='bank'&&<div className="booking-private-method"><h3>Transfer bank</h3><dl className="booking-private-details"><Info label="Bank">{d.method.details.bank}</Info><Info label="Nomor rekening">{d.method.details.accountNumber}<button type="button" className="booking-private-text-button" onClick={()=>copy(d.method.details.accountNumber,'Nomor rekening')}>Salin rekening</button></Info><Info label="Atas nama">{d.method.details.accountName}</Info></dl></div>}
 {showMethod&&d.method?.kind==='qris'&&<div className="booking-private-method"><h3>QRIS pembayaran</h3><div className="booking-private-qr"><Asset src={'/api/status/'+token+'/qris'} label="QRIS tujuan pembayaran" width={300} height={300}/></div></div>}
 {d.proofs.length>0&&<div className="booking-private-method"><h3>Riwayat bukti pembayaran</h3>{d.proofs.map(p=><div className="booking-private-proof-row" key={p.id}><strong>{money(p.amount)}</strong><span>{proofLabels[p.status]??'Status belum diketahui'}</span>{p.reason&&<small>{p.reason}</small>}</div>)}</div>}
 {needsProof&&<Proof key={d.id+':'+initialPaymentDue(d.upfront,d.received-d.refunded)} token={token} amount={initialPaymentDue(d.upfront,d.received-d.refunded)} onSaved={load}/>}</section>}
 <Changes token={token} data={d} onSaved={load}/><RefundStatus token={token} data={d} onSaved={load}/><section className="booking-private-card"><ReservationTerms policy={d} total={d.total}/></section>
 </div></div>
 <section className="booking-private-security"><div><strong>Simpan tautan privat Anda</strong><p>Siapa pun yang memiliki tautan ini dapat melihat reservasi. Jangan bagikan kepada orang lain.</p></div><button type="button" className="booking-private-secondary" onClick={()=>copy(window.location.origin+'/status/'+encodeURIComponent(token),'Tautan privat')}>Salin tautan privat</button></section>{notification}
 </div>;
}
