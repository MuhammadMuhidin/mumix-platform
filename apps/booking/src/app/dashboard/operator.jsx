// @ts-nocheck
import PaginationControls from "../components/pagination-controls";
'use client';
import PageSkeleton from '../components/page-skeleton';
import {Modal,Empty,Notice,Stats,Tabs,Status,WorkIcon,Confirmation} from './work-ui';
import {useEffect,useState,useCallback,useRef} from 'react';
import {useRouter} from 'next/navigation';
import ManualReservation from './manual-reservation';
import QR from '../components/qr';
import CheckinPanel from './checkin-panel';
import {operationState} from '../../domain/lifecycle-clock.mjs';
import Lifecycle from './lifecycle';
import ReservationPolicyDetail from './reservation-policy-detail';
import {cancellationRefund} from '../../domain/refund.mjs';
import {proofLabels,reservationStatusLabels as labels} from '../../domain/private-status.mjs';
import {isTerminal} from '../../domain/state.mjs';
import {paymentPresentation} from '../../domain/payment-presentation.mjs';
import {visiblePolling,beginRead,cancelRead,currentRead,finishRead,activeRead,readSignal,friendlyError,mutationError,responseJson} from '../../domain/visible-polling.mjs';
import Link from 'next/link';
const money=n=>Number(n).toLocaleString('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0});
const offset={'Asia/Jakarta':'+07:00','Asia/Pontianak':'+07:00','Asia/Makassar':'+08:00','Asia/Jayapura':'+09:00'};
/** @returns {React.ReactElement} */
export default function Operator(){
 const router=useRouter();
 const [catalog,setCatalog]=useState(null),[listReady,setListReady]=useState(false),[items,setItems]=useState([]),[more,setMore]=useState(false),[detail,setDetail]=useState(null),[view,setView]=useState('list'),[manualOpen,setManualOpen]=useState(false),[day,setDay]=useState(''),[span,setSpan]=useState(1),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[paymentStatus,setPaymentStatus]=useState(''),[serviceId,setServiceId]=useState(''),[resourceId,setResourceId]=useState(''),[page,setPage]=useState(0),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[scanOpen,setScanOpen]=useState(false),[summary,setSummary]=useState(null),[tasks,setTasks]=useState([]),[now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(id);},[]);
 const [catalogError,setCatalogError]=useState(''),[listError,setListError]=useState(''),[detailError,setDetailError]=useState(''),[detailMsg,setDetailMsg]=useState('');
 const [review,setReview]=useState(null);const reviewRef=useRef(null),reviewTrigger=useRef(null);
 const catalogRead=useRef(null),listRead=useRef(null),detailRead=useRef(null),detailTarget=useRef(null),actionLock=useRef(false);
 const request=useCallback(async(action,data,path='/api/operator',signal)=>responseJson(await fetch(path,{method:'POST',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(path==='/api/operator'?{action,data}:data)})),[]);
 const loadCatalog=useCallback(async () => {
  if(!activeRead())return;
  const controller=beginRead(catalogRead);if(!controller)return;
  try{const j=await responseJson(await fetch('/api/operator',{cache:'no-store',signal:readSignal(controller)}));if(!currentRead(catalogRead,controller))return;setCatalog(j);setDay(new Intl.DateTimeFormat('en-CA',{timeZone:j.tenant.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));setCatalogError('');}
  catch(e){if(currentRead(catalogRead,controller)){setCatalogError(friendlyError(e));if(e.status===401)router.push('/login');}}
  finally{finishRead(catalogRead,controller);}
 }, [router]);
 useEffect(()=>{if(catalog)return;return visiblePolling({run:loadCatalog,cancel:()=>cancelRead(catalogRead),document,window});},[catalog,loadCatalog]);
 const timezone=catalog?.tenant.timezone;
 const refresh=useCallback(async(force=false)=>{
  if(!day||!timezone||!activeRead()||(!force&&actionLock.current))return;
  const controller=beginRead(listRead,force);if(!controller)return;
  try{const from=new Date(day+'T00:00:00'+offset[timezone]),to=new Date(+from+span*86400000);const data=await request('list',{from:from.toISOString(),to:to.toISOString(),search,status,paymentStatus,serviceId:serviceId||null,resourceId:resourceId||null,page,calendar:view==='calendar'},'/api/operator',readSignal(controller));
   if(!currentRead(listRead,controller))return;setItems(data.items);setSummary(data.summary);setTasks(data.tasks??[]);setMore(data.more);setListReady(true);setListError('');
  }catch(e){if(currentRead(listRead,controller)){setListError(friendlyError(e));if(e.status===401&&!actionLock.current&&!document.activeElement?.closest('form'))router.push('/login');}}
  finally{finishRead(listRead,controller);}
 },[day,timezone,span,search,status,paymentStatus,serviceId,resourceId,page,request,view,router]);
 useEffect(()=>{if(!day||!timezone)return;return visiblePolling({run:()=>refresh(),cancel:()=>cancelRead(listRead),document,window});},[day,timezone,refresh]);
 const detailId=detail?.id;
 const readDetail=useCallback(async(id,force=false)=>{
  if(!activeRead()||detailTarget.current!==id||(!force&&(actionLock.current||reviewRef.current||document.activeElement?.closest('dialog form,dialog .booking-confirmation'))))return false;
  const controller=beginRead(detailRead,force);if(!controller)return false;
  try{const d=await request('detail',{id},'/api/operator',readSignal(controller));if(!currentRead(detailRead,controller)||detailTarget.current!==id)return false;if(!force&&(reviewRef.current||document.activeElement?.closest('dialog form,dialog .booking-confirmation')))return false;setDetail(d);setDetailError('');return true;}
  catch(e){if(currentRead(detailRead,controller)&&detailTarget.current===id){setDetailError(friendlyError(e));if(e.status===401&&!actionLock.current&&!document.activeElement?.closest('form'))router.push('/login');}return false;}
  finally{finishRead(detailRead,controller);}
 },[request,router]);
 const open=useCallback(async id=>{setMsg('');setDetailMsg('');setDetailError('');detailTarget.current=id;if(!activeRead()){setDetailError('Koneksi terganggu. Periksa koneksi internet Anda.');return;}await readDetail(id,true);},[readDetail]);
 function closeDetail(){reviewRef.current=null;setReview(null);setMsg('');detailTarget.current=null;cancelRead(detailRead);setDetail(null);setDetailMsg('');setDetailError('');}
 useEffect(()=>{if(!detailId)return;return visiblePolling({run:()=>readDetail(detailId),cancel:()=>cancelRead(detailRead),document,window});},[detailId,readDetail]);
 useEffect(()=>()=>cancelRead(detailRead),[]);
 const successMessage=m=>['Tersimpan','Refund tercatat','Tautan privat disalin','Nomor reservasi disalin','Reservasi berhasil dibuat'].includes(m);
 function beginAction(){if(actionLock.current)return false;actionLock.current=true;cancelRead(listRead);cancelRead(detailRead);setBusy(true);setMsg('');setDetailMsg('');return true;}
 function endAction(){actionLock.current=false;setBusy(false);}
 async function syncAfterAction(id){await refresh(true);if(id){detailTarget.current=id;return readDetail(id,true);}return false;}
 async function act(action,data,path){if(!beginAction())return;try{const res=await request(action,data,path);const id=data.bookingId||data.id||res.id;const opened=await syncAfterAction(id);if(action==='attendance'&&data.action==='scan')setScanOpen(false);if(detail||opened)setDetailMsg('Tersimpan');else setMsg('Tersimpan');}catch(e){(detail&&!scanOpen?setDetailMsg:setMsg)(mutationError(e));}finally{endAction();}}
 function beginReview(intent,run){if(actionLock.current||reviewRef.current)return;cancelRead(detailRead);reviewTrigger.current=document.activeElement;const next={intent,run};reviewRef.current=next;setReview(next);setDetailMsg('');}
 function closeReview(){reviewRef.current=null;setReview(null);requestAnimationFrame(()=>reviewTrigger.current?.isConnected&&reviewTrigger.current.focus());}
 async function confirmReview(){if(actionLock.current||!reviewRef.current)return;const next=reviewRef.current;await next.run();closeReview();}
 function customerRows(){return [['Pengunjung',detail.customer],['Layanan',detail.service],['Jadwal',fmt(detail.start)+' – '+fmt(detail.end)]];}
 const methodLabel=method=>({cash:'Tunai',bank:'Transfer bank',qris:'QRIS'})[method]||method;
 function reviewAction(action,data,path){
  const descriptions={
   cancel:['Batalkan reservasi?','Batalkan reservasi','Reservasi akan dibatalkan jika memenuhi ketentuan. Sistem menghitung kewajiban pengembalian dana sesuai aturan.',true],
   reconcile_unfulfilled:['Tutup reservasi?','Batalkan reservasi','Jadwal tidak dapat dipenuhi. Pengembalian dana, jika ada, ditangani pengelola.',true],
   reject:['Tolak reservasi?','Tolak reservasi','Reservasi ditolak dan slot dilepas. Dana yang telah diterima akan direkonsiliasi sesuai ketentuan.',true],
   approve_cancel:['Setujui pembatalan?','Setujui pembatalan','Reservasi dibatalkan atas permintaan pengunjung. Slot dilepas dan kewajiban pengembalian dana dihitung sesuai kebijakan. Sistem tidak melakukan transfer otomatis.',true],
   reject_cancel:['Tolak permintaan pembatalan?','Tolak permintaan','Permintaan pembatalan ditolak. Status reservasi mengikuti ketentuan yang berlaku.',true],
   no_show:['Tandai tidak hadir?','Tandai tidak hadir','Status tidak hadir hanya dapat dicatat setelah toleransi keterlambatan terlewati. Ketentuan pengembalian dana tetap berlaku.',true],
   approve_change:['Setujui perubahan jadwal?','Setujui perubahan','Jadwal berubah hanya jika seluruh syarat terpenuhi. Pastikan selisih yang dicatat benar-benar diterima.',false],
   reject_change:['Tolak perubahan jadwal?','Tolak perubahan','Pengajuan perubahan ditolak; jadwal lama tetap berlaku sesuai status reservasi.',true],
   complete:['Selesaikan reservasi?','Selesaikan reservasi',Date.parse(detail.end)>now?'Jadwal belum berakhir. Konfirmasi bahwa layanan benar-benar selesai lebih awal. Slot tetap terlindungi hingga waktu dan jeda berakhir.':'Pastikan layanan sudah selesai. Pastikan pembayaran yang diwajibkan sudah lunas.',false]
  };
  const item=descriptions[data.action];
  if(!item)return act(action,data,path);
  const [title,label,description,danger]=item,rows=customerRows();
  if(data.action==='cancel')rows.push(['Pihak yang membatalkan',data.business?'Usaha':'Pengunjung']);
  const cancellation=detail.cancellations?.find(c=>c.id===data.cancellationId);
  if(cancellation)rows.push(['Alasan pengunjung',cancellation.reason]);
  if(data.action==='approve_cancel'&&cancellation)rows.push(['Estimasi pengembalian',money(cancellationRefund(detail.policy,Date.parse(detail.start),Date.parse(cancellation.created_at),Number(detail.balance.net),Number(detail.balance.refundDue)))]);
  if(data.reason)rows.push([data.action==='reject_cancel'?'Alasan penolakan':'Alasan',data.reason]);
  const change=detail.changes?.find(c=>c.id===data.rescheduleId);
  if(change)rows.push(['Jadwal baru',fmt(change.starts_at)+' – '+fmt(change.ends_at)]);
  if(data.action==='approve_change')rows.push(['Selisih diterima',money(data.amount)],['Metode',methodLabel(data.method)]);
  beginReview({title,label,description,danger,icon:'calendar',rows},()=>act(action,data,path));
 }
 function pay(e,action,extra={}){e.preventDefault();const fd=Object.fromEntries(new FormData(e.currentTarget)),data={...fd,...extra,action,bookingId:detail.id,...('amount'in fd?{amount:Number(fd.amount)}:{})};
   if(action==='onsite'){// @ts-ignore
   data.operationKey=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');}
   const proof=detail.proofs.find(p=>p.id===extra.proofId),reject=action==='verify'&&data.amount===0,rows=customerRows();
   if(proof)rows.push(['Nominal pada bukti',money(proof.amount)]);
   rows.push(['Dana diterima',money(data.amount)]);
   if(data.method){// @ts-ignore
   rows.push(['Metode',methodLabel(data.method)]);}
   if(data.reason){// @ts-ignore
   rows.push(['Alasan',data.reason]);}
   beginReview({title:reject?'Tolak bukti pembayaran?':action==='verify'?'Verifikasi dana?':'Catat pelunasan?',label:reject?'Tolak bukti':action==='verify'?'Verifikasi dana':'Catat pembayaran',description:reject?'Bukti ditolak karena tidak ada dana yang diterima. Status selanjutnya mengikuti aturan reservasi.':'Pastikan nominal yang dicatat sesuai dana yang benar-benar diterima.',danger:reject,icon:'wallet',rows},()=>act('',data,'/api/payments'));}
 }
 function verifyProof(e,p){e.preventDefault();const fd=new FormData(e.currentTarget),accept=e.nativeEvent.submitter?.value==='accept',reason=String(fd.get('reason')??'').trim();
  if(!accept&&!reason){setDetailMsg('Isi alasan penolakan bukti.');return;}
  const closed=isTerminal(detail.status),direct=detail.flowVersion===2||detail.confirmation==='auto',data={action:'verify_exact',bookingId:detail.id,proofId:p.id,accept,reason:accept?'':reason};
  beginReview({title:accept?(closed||!direct?'Catat pembayaran?':'Konfirmasi reservasi?'):'Tolak bukti?',label:accept?(closed||!direct?'Catat pembayaran':'Terima & konfirmasi'):'Tolak bukti',description:accept?'Pastikan dana dengan nominal ini benar-benar diterima. '+(closed?'Reservasi tetap ditutup; pengembalian ditangani pengelola.':direct?'Reservasi akan langsung terkonfirmasi jika jadwal belum lewat.':'Reservasi lama mengikuti aturan konfirmasi awal.'):'Sampaikan alasan penolakan. Jika dana sudah diterima tetapi tidak sesuai, selesaikan langsung dengan pengunjung; jangan minta transfer ulang sebelum jelas.',danger:!accept,icon:'wallet',rows:[...customerRows(),['Nominal',money(p.amount)],...(!accept?[['Alasan',reason]]:[])]},()=>act('',data,'/api/payments'));
 }
 function refund(ob){beginReview({title:'Tandai dana sudah dikembalikan?',label:'Sudah dikembalikan',icon:'wallet',description:'Pastikan dana telah dikembalikan kepada pengunjung. Sistem hanya mencatat tindakan ini.',rows:[...customerRows(),['Nominal',money(ob.amount)]]},()=>act('',{action:'refund_simple',bookingId:detail.id,obligationId:ob.id},'/api/payments'));}
 function syncNotice(message){return message?<p role="status" className="booking-sync-warning">{message} Data yang ditampilkan mungkin belum terbaru. Sistem mencoba kembali secara otomatis.</p>:null;}
 if(!catalog||!listReady)return catalogError||listError?<section className="booking-work-panel">{syncNotice(catalogError||listError)}<button type="button" onClick={()=>catalog?refresh(true):loadCatalog()}>Coba lagi</button></section>:<PageSkeleton variant="list" compact/>;
 const fmt=x=>new Date(x).toLocaleString('id-ID',{timeZone:timezone,dateStyle:'medium',timeStyle:'short'});
 const hour=x=>new Date(x).toLocaleTimeString('id-ID',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const reservationDate=x=>new Date(x).toLocaleDateString('id-ID',{timeZone:timezone,dateStyle:'medium'});
 const reservationDates=b=>{const start=reservationDate(b.start),end=reservationDate(b.end);return start===end?start:start+' – '+end;};
 const dayLabel=x=>new Date(x+'T12:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const moveDay=n=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n*span);setDay(d.toISOString().slice(0,10));setPage(0);};
 async function copy(value,message){try{await navigator.clipboard.writeText(value);setDetailMsg(message);}catch{setDetailMsg('Gagal menyalin. Silakan coba lagi.');}}
 const methods=<select name="method"><option value="cash">Tunai</option><option value="bank">Transfer</option><option value="qris">QRIS</option></select>;
 const payment=detail?paymentPresentation(detail):null;
 const resources=[...new Map(catalog.services.flatMap(s=>s.groups).map(g=>[g.id,g])).values()];
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const chooseDay=n=>{setDay(new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10));setSpan(1);setPage(0);};

// Loading/skeleton state - render early
if(!catalog||!listReady){
  return catalogError||listError
    ?<section className="booking-work-panel">{syncNotice(catalogError||listError)}<button type="button" onClick={()=>catalog?refresh(true):loadCatalog()}>Coba lagi</button></section>
    :<PageSkeleton variant="list" compact />;
}
 return <><Notice message={detail||scanOpen?'':msg} success={successMessage(msg)} onDismiss={()=>setMsg('')}/>{!detail&&!scanOpen&&<>{syncNotice(listError)}<Notice message={listError?'':detailError} onDismiss={()=>setDetailError('')}/></>}<section className="booking-work-panel booking-reservation-overview"><div className="booking-work-card-head"><div><h2>Ringkasan reservasi</h2><p className="mumix-admin-note">{dayLabel(day)} · sesuai filter</p></div></div><Stats items={[[ 'Total reservasi',summary?.total??0,'calendar','purple'],['Belum terkonfirmasi',summary?.pending??0,'clock','amber'],['Berlangsung',summary?.running??0,'clock','blue'],['Selesai',summary?.completed??0,'check','green']]}/><div className="booking-precision-reservation-actions"><button type="button" disabled={manualOpen||busy} onClick={()=>{setMsg('');setManualOpen(true);}}><WorkIcon name="plus"/> Reservasi</button><button type="button" className="booking-work-secondary booking-scan-action" onClick={()=>{setMsg('');setScanOpen(true);}}><WorkIcon name="qr"/> Check-in QR</button></div></section>{tasks.length>0&&<section className="booking-work-panel booking-pending-actions"><div className="booking-work-card-head"><h2>Perlu tindakan</h2><p className="mumix-admin-note">Seluruh tanggal</p></div>{tasks.map(g=><details className="booking-work-filter" key={g.kind}><summary>{g.kind} · {g.count}</summary>{g.items.map(b=><button className="booking-work-secondary booking-task-row" type="button" key={b.id} onClick={()=>open(b.id)}><span>{b.name}</span><small>{fmt(b.start)}</small></button>)}{g.count>g.items.length&&<p className="mumix-admin-note">Menampilkan 50 pekerjaan terawal. Selesaikan antrean untuk melihat berikutnya.</p>}</details>)}</section>}<section className="booking-work-panel"><div className="booking-work-card-head"><h2>Jadwal reservasi</h2></div>{view==='calendar'&&more&&<p>Kalender menampilkan hasil halaman ini. Gunakan navigasi halaman untuk melihat reservasi lainnya.</p>}{<><Tabs items={[[ 'list','Daftar'],['calendar','Kalender']]} value={view} onChange={v=>{setPage(0);setView(v);}}/><div className="booking-date-nav"><button type="button" className="booking-work-secondary" aria-label="Tanggal sebelumnya" onClick={()=>moveDay(-1)}>‹</button><strong>{dayLabel(day)}</strong><button type="button" className="booking-work-secondary" aria-label="Tanggal berikutnya" onClick={()=>moveDay(1)}>›</button></div><div className="booking-work-tabs"><button type="button" aria-pressed={day===today&&span===1} onClick={()=>chooseDay(0)}>Hari ini</button><button type="button" aria-pressed={day===new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10)&&span===1} onClick={()=>chooseDay(1)}>Besok</button><button type="button" aria-pressed={day===today&&span===7} onClick={()=>{setDay(today);setSpan(7);setPage(0);}}>7 hari</button></div><details className="booking-work-filter"><summary>Filter lanjutan</summary><div className="filters"><label>Tanggal<input type="date" value={day} onChange={e=>{if(e.target.value){setDay(e.target.value);setPage(0);}}}/></label><label>Rentang<select value={span} onChange={e=>{setSpan(Number(e.target.value));setPage(0);}}><option value="1">Harian</option><option value="7">Mingguan</option><option value="31">31 hari</option></select></label><label>Cari<input value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label><label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}><option value="">Semua</option><option value="waiting">Belum terkonfirmasi</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Pembayaran<select value={paymentStatus} onChange={e=>{setPaymentStatus(e.target.value);setPage(0);}}><option value="">Semua</option><option value="free">Gratis</option><option value="unpaid">Belum bayar</option><option value="partial">DP / sebagian</option><option value="paid">Lunas</option><option value="refund_due">Pengembalian belum selesai</option><option value="proof">Bukti perlu diperiksa</option></select></label><label>Layanan<select value={serviceId} onChange={e=>{setServiceId(e.target.value);setPage(0);}}><option value="">Semua</option>{catalog.services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Sumber daya<select value={resourceId} onChange={e=>{setResourceId(e.target.value);setPage(0);}}><option value="">Semua</option>{resources.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label></div></details></>}
 {!items.length&&<Empty>Belum ada reservasi pada filter ini.</Empty>}
 {view==='list'&&items.length>0?<><div className="booking-mobile-cards">{items.map(b=><button type="button" className="booking-reservation-card" key={b.id} aria-label={'Detail reservasi '+b.name} onClick={()=>open(b.id)}><span className="booking-reservation-card-top"><span className="booking-time-tile"><strong>{hour(b.start)}</strong><small>{hour(b.end)}</small></span><span className="booking-reservation-person"><strong>{b.name}</strong><small>{b.service}{b.resources.length?' · '+b.resources.join(', '):''}</small><small>{reservationDates(b)}</small></span><WorkIcon name="chevron"/></span><span className="booking-reservation-card-bottom"><Status status={b.status} active={!isTerminal(b.status)}>{labels[b.status]}</Status><span>{isTerminal(b.status)?'Nilai reservasi':'Sisa tagihan'} <strong>{money(isTerminal(b.status)?b.total:Math.max(0,b.total-b.net))}</strong></span></span></button>)}</div><div className="table booking-desktop-table"><table><thead><tr><th>Jadwal</th><th>Pengunjung</th><th>Layanan</th><th>Status</th><th>Tagihan</th></tr></thead><tbody>{items.map(b=><tr key={b.id}><td>{fmt(b.start)}</td><td><button onClick={()=>open(b.id)}>{b.name}</button></td><td>{b.service} · {b.resources.join(', ')}</td><td><Status status={b.status} active={!isTerminal(b.status)}>{labels[b.status]}</Status></td><td>{isTerminal(b.status)?'—':money(Math.max(0,b.total-b.net))}</td></tr>)}</tbody></table></div></>:view==='calendar'?<div className="calendar">{Array.from({length:span},(_,i)=>{const date=new Date(Date.parse(day+'T00:00:00'+offset[timezone])+i*86400000);const next=new Date(+date+86400000);return <article key={i}><strong>{date.toLocaleDateString('id-ID',{timeZone:timezone,weekday:'short',month:'short',day:'numeric'})}</strong>{items.filter(b=>Date.parse(b.start)<+next&&Date.parse(b.end)>+date).map(b=><button key={b.id} onClick={()=>open(b.id)}>{fmt(b.start)} · {b.name} · {b.resources.join(', ')} · {labels[b.status]}</button>)}</article>;})}</div>:null}
 {(page>0||more)&&<PaginationControls page={page+1} onPrevious={page>0?()=>setPage(p=>p-1):undefined} onNext={more?()=>setPage(p=>p+1):undefined}/>}
 {scanOpen&&<Modal title="Check-in QR" busy={busy} onClose={()=>{setScanOpen(false);setMsg('');}}>{syncNotice(listError)}<CheckinPanel busy={busy} message={msg} onScan={code=>act('attendance',{action:'scan',code})}/></Modal>}</section>
 {manualOpen&&<ManualReservation initialDate={day} onClose={()=>setManualOpen(false)} onCreated={async b=>{setManualOpen(false);await refresh(true);detailTarget.current=b.id;const opened=await readDetail(b.id,true);if(opened)setDetailMsg('Reservasi berhasil dibuat');else setMsg('Reservasi berhasil dibuat');}}/>}
 {detail&&!scanOpen&&<Modal title={review?review.intent.title:'Detail reservasi'} busy={busy} hideClose={Boolean(review)} onClose={review?closeReview:closeDetail}><Notice message={detailMsg} success={successMessage(detailMsg)} onDismiss={()=>setDetailMsg('')}/>{syncNotice(detailError||listError)}{review&&<Confirmation intent={review.intent} busy={busy} heading={false} onCancel={closeReview} onConfirm={confirmReview}/>}<section className="booking-reservation-detail booking-confirm-content" hidden={Boolean(review)}>
 <div className="booking-detail-status" data-status={detail.status}><WorkIcon name={isTerminal(detail.status)?'clock':'calendar'}/><div><strong>{labels[detail.status]}</strong><p>{isTerminal(detail.status)?'Reservasi tidak lagi aktif.':operationState(detail).label??'Status reservasi saat ini.'}</p></div></div>
 <div className="booking-detail-person"><h3>{detail.customer}</h3><p>{detail.service}</p></div>
 <dl className="booking-detail-facts"><div><dt><WorkIcon name="calendar"/> Jadwal</dt><dd>{fmt(detail.start)} – {fmt(detail.end)}</dd></div><div><dt><WorkIcon name="users"/> Peserta</dt><dd>{detail.participants}</dd></div>{detail.resources?.length>0&&<div><dt><WorkIcon name="room"/> Sumber daya</dt><dd>{detail.resources.join(', ')}</dd></div>}<div><dt>WhatsApp</dt><dd>{detail.phone}</dd></div></dl>
 <div className="booking-detail-finance"><h3>Pembayaran</h3><p>{detail.total===0?'Gratis':detail.balance.net>=detail.total?'Lunas':detail.balance.net>0?'DP':'Belum bayar'}{payment.settlement&&!isTerminal(detail.status)&&detail.balance.net<detail.total?' · '+payment.settlement:null}</p><dl className="booking-detail-facts"><div><dt>Nilai reservasi</dt><dd>{money(detail.total)}</dd></div><div><dt>Sudah dibayar</dt><dd>{money(detail.balance.received)}</dd></div>{detail.balance.refunded>0&&<div><dt>Dikembalikan</dt><dd>{money(detail.balance.refunded)}</dd></div>}{!isTerminal(detail.status)&&<div><dt>Sisa tagihan</dt><dd>{money(Math.max(0,detail.total-detail.balance.net))}</dd></div>}{Number(detail.balance.refundDue)>0&&<div><dt>Menunggu pengembalian</dt><dd>{money(detail.balance.refundDue)}</dd></div>}</dl></div>
 <div className="booking-detail-links"><div><Link href={'/status/'+detail.privateToken}><WorkIcon name="link"/> Tautan privat dan dokumen pengunjung</Link><button type="button" className="booking-work-secondary" aria-label="Salin tautan privat" onClick={()=>copy(location.origin+'/status/'+detail.privateToken,'Tautan privat disalin')}><WorkIcon name="copy"/></button></div><details className="booking-work-filter"><summary>Tampilkan QR reservasi</summary><QR value={(typeof location!=='undefined'?location.origin:'')+'/status/'+detail.privateToken} label="QR tautan reservasi"/></details><details className="booking-work-filter"><summary>Nomor reservasi</summary><p>{detail.id}</p><button type="button" className="booking-work-secondary" onClick={()=>copy(detail.id,'Nomor reservasi disalin')}>Salin nomor</button></details></div>
 {['approval_pending','confirmed','checked_in'].includes(detail.status)&&<div className="booking-work-actions booking-detail-primary">{detail.status==='approval_pending'&&Date.parse(detail.start)>now&&<button disabled={busy} onClick={()=>act('attendance',{action:'confirm',id:detail.id})}>Konfirmasi</button>}{detail.status==='confirmed'&&detail.cancellations?.some(c=>c.state==='pending')&&<p role="status">Selesaikan permintaan pembatalan sebelum check-in.</p>}{detail.status==='confirmed'&&!detail.cancellations?.some(c=>c.state==='pending')&&!detail.changes?.some(c=>c.state==='pending')&&operationState(detail).canCheckin&&(detail.policy?.settleBefore!=='checkin'||detail.balance.net>=detail.total)&&<button disabled={busy} onClick={()=>act('attendance',{action:'checkin',id:detail.id})}>Check-in</button>}{detail.status==='checked_in'&&detail.balance.net>=detail.total&&<button disabled={busy} onClick={()=>reviewAction('attendance',{action:'complete',id:detail.id,earlyConfirmed:Date.parse(detail.end)>now})}>Selesaikan</button>}</div>}
 {detail.proofs.filter(p=>p.status==='pending').map(p=><div key={p.id} className="booking-cancel-panel"><h3>Bukti pembayaran</h3><p><a href={'/api/payments/evidence/'+p.id+'?kind=proof'} target="_blank" rel="noreferrer">Lihat bukti</a> · {money(p.amount)}</p><form onSubmit={e=>verifyProof(e,p)}><label>Alasan jika ditolak<input name="reason" maxLength={500}/></label><div className="booking-work-actions"><button className="booking-work-secondary" name="decision" value="reject" disabled={busy}>Tolak</button><button name="decision" value="accept" disabled={busy}>{isTerminal(detail.status)||detail.flowVersion!==2&&detail.confirmation==='manual'?'Terima pembayaran':'Terima & konfirmasi'}</button></div></form></div>)}
 {detail.proofs.some(p=>p.status!=='pending')&&<details className="booking-work-filter"><summary>Riwayat bukti pembayaran</summary>{detail.proofs.filter(p=>p.status!=='pending').map(p=><p key={p.id}><a href={'/api/payments/evidence/'+p.id+'?kind=proof'} target="_blank" rel="noreferrer">Bukti</a> · {money(p.amount)} · {proofLabels[p.status]} {p.reason}</p>)}</details>}
 {['confirmed','checked_in'].includes(detail.status)&&detail.total>detail.balance.net&&<form onSubmit={e=>pay(e,'onsite')}><h3>Pelunasan di tempat</h3><p><strong>{money(detail.total-detail.balance.net)}</strong></p><input name="amount" type="hidden" value={detail.total-detail.balance.net}/><label>Metode{methods}</label><button disabled={busy}>Catat pelunasan</button></form>}
 <Lifecycle key={detail.id} detail={detail} catalog={catalog} act={reviewAction} busy={busy}/>
 <ReservationPolicyDetail key={detail.id+'-terms'} detail={detail}/>

 {detail.refunds.length>0&&<div className="booking-refund-panel"><h3>Pengembalian dana</h3>{detail.refunds.map(o=><div key={o.id} className="booking-refund-card" data-state={o.state}><div className="booking-refund-head"><strong>{money(o.amount)}</strong><span className="booking-cancel-status" data-state={o.state==='paid'?'approved':'pending'}>{o.state==='paid'?'Sudah dikembalikan':'Belum dikembalikan'}</span></div><p>{o.reason}</p>{o.state==='due'&&<><p>Kembalikan dana langsung kepada pengunjung.</p>{detail.refundDestination&&<details><summary>Rekening yang pernah disimpan</summary><p>{detail.refundDestination.bank} · {detail.refundDestination.accountNumber} · {detail.refundDestination.accountName}</p></details>}<button type="button" disabled={busy} onClick={()=>refund(o)}>Tandai sudah dikembalikan</button></>}</div>)}</div>}
 </section></Modal>}</>;
