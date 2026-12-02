'use client';
import {friendlyError} from '../../domain/visible-polling.mjs';
import PageSkeleton from '../components/page-skeleton';
import {Notice,Stats,Empty,Tabs,Modal,WorkIcon} from './work-ui';
import {useEffect,useState,useRef} from 'react';
const labels={held:'Menunggu pembayaran',proof_pending:'Verifikasi pembayaran',approval_pending:'Menunggu persetujuan',correction:'Perbaikan',confirmed:'Terkonfirmasi',checked_in:'Hadir',completed:'Selesai',cancelled:'Dibatalkan',rejected:'Ditolak',expired:'Kedaluwarsa',no_show:'Tidak hadir'};
const offsets={'Asia/Jakarta':'+07:00','Asia/Pontianak':'+07:00','Asia/Makassar':'+08:00','Asia/Jayapura':'+09:00'};
const previewLimit=100,pageSize=10;
const numberFormat=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
function reportDuration(minutes){
 const hours=Math.floor(minutes/60),remaining=minutes%60;
 return [hours?numberFormat.format(hours)+' jam':'',remaining||!hours?numberFormat.format(remaining)+' menit':''].filter(Boolean).join(' ');
}
function ResourceUsage({items}){
 if(!items.length)return null;
 return <section className="booking-report-resource-usage" aria-label="Penggunaan sumber daya">
  <h3>Penggunaan sumber daya</h3>
  <p>Jumlah dan total durasi reservasi terkonfirmasi, hadir, atau selesai.</p>
  <div className="booking-report-resource-list">{items.map(item=><article key={item.name} className="booking-report-resource-item"><h4>{item.name}</h4><dl><div><dt>Reservasi terjadwal</dt><dd>{numberFormat.format(item.reservationCount)}</dd></div><div><dt>Durasi terjadwal</dt><dd>{reportDuration(item.durationMinutes)}</dd></div><div><dt>Hadir</dt><dd>{numberFormat.format(item.attendedCount??0)}</dd></div><div><dt>Durasi kehadiran tercatat</dt><dd>{reportDuration(item.attendanceMinutes??0)}</dd></div></dl></article>)}</div>
 </section>;
}
function ReportRows({doc,page,onPage}){
 const preview=doc.rows.slice(0,previewLimit),pages=Math.ceil(preview.length/pageSize),safePage=Math.min(page,pages-1),start=safePage*pageSize,rows=preview.slice(start,start+pageSize);
 const value=v=>v==null||v===''?'—':String(v);
 return <div className="booking-report-results">
  <div className="booking-report-data-heading"><h3>Detail laporan</h3><small>{start+1}–{start+rows.length} dari {preview.length} baris pratinjau</small></div>
  <div className="booking-report-table" role="region" aria-label="Tabel detail laporan, gulir untuk melihat seluruh kolom" tabIndex={0}><table><thead><tr>{doc.columns.map((x,i)=><th scope="col" key={i}>{x}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={start+i}>{doc.columns.map((_,j)=><td key={j}>{value(r[j])}</td>)}</tr>)}</tbody></table></div>
  <div className="booking-report-mobile">{rows.map((r,i)=><article key={start+i} className="booking-report-row"><h4>Data {start+i+1}</h4><dl>{doc.columns.map((column,j)=><div key={j}><dt>{column}</dt><dd>{value(r[j])}</dd></div>)}</dl></article>)}</div>
  {pages>1&&<div className="booking-report-pagination"><button type="button" className="booking-work-secondary" disabled={safePage===0} onClick={()=>onPage(safePage-1)}>Sebelumnya</button><span>Halaman {safePage+1} / {pages}</span><button type="button" className="booking-work-secondary" disabled={safePage+1>=pages} onClick={()=>onPage(safePage+1)}>Berikutnya</button></div>}
 </div>;
}
function reportFilter(c,zone){const offset=offsets[zone],from=new Date(c.from+'T00:00:00'+offset),to=new Date(Date.parse(c.to+'T00:00:00'+offset)+86400000);
  if(!Number.isFinite(+from)||!Number.isFinite(+to)||to<=from)throw Error('Rentang tanggal tidak valid');
  return {...c,from:from.toISOString(),to:to.toISOString(),serviceId:c.serviceId||null,resourceId:c.resourceId||null};
 }

export default function Reports({owner}){
 const [cat,setCat]=useState(null),[doc,setDoc]=useState(null),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[period,setPeriod]=useState('today'),[criteria,setCriteria]=useState(null),[draft,setDraft]=useState(null),[resultPage,setResultPage]=useState(0);
 const lock=useRef(false);
 useEffect(()=>{const controller=new AbortController();fetch('/api/operator',{signal:controller.signal}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error);const today=new Intl.DateTimeFormat('en-CA',{timeZone:j.tenant.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());setCat(j);setCriteria({from:today,to:today,kind:'operations',serviceId:'',resourceId:'',status:''});}).catch(e=>{if(!controller.signal.aborted)setMsg(friendlyError(e));});return()=>controller.abort();},[]);
 useEffect(()=>{if(!cat||!criteria)return;const controller=new AbortController();
  async function load(){try{const filter=reportFilter(criteria,cat.tenant.timezone);
   const r=await fetch('/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({filter,format:null})});const j=await r.json();if(!r.ok)throw Error(j.error);if(!controller.signal.aborted)setDoc({data:j,criteria});
  }catch(e){if(!controller.signal.aborted)setMsg(friendlyError(e));}}
  load();return()=>controller.abort();
 },[cat,criteria]);
 async function download(format){if(lock.current||!doc||doc.criteria!==criteria)return;lock.current=true;setBusy(true);setMsg('');try{const r=await fetch('/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({filter:reportFilter(criteria,cat.tenant.timezone),format})});if(!r.ok)throw Error((await r.json()).error);const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;const filename=/filename="([a-z0-9-]+\.(?:pdf|xlsx))"/i.exec(r.headers.get('Content-Disposition')||'')?.[1];a.download=filename||'mumix-booking.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){setMsg(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 function update(next){setMsg('');setResultPage(0);setCriteria(next);}
 if(!cat||!criteria)return msg?<p role="alert">{msg}</p>:<PageSkeleton variant="report" compact/>;
 const resources=[...new Map(cat.services.flatMap(s=>s.groups).map(g=>[g.id,g])).values()],result=doc?.criteria===criteria?doc.data:null;
 function choose(p){if(busy)return;if(p==='custom'){setDraft({...criteria});return;}setPeriod(p);const today=new Intl.DateTimeFormat('en-CA',{timeZone:cat.tenant.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),d=new Date(today+'T00:00:00Z'),start=new Date(d),end=new Date(d);if(p==='week'){start.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));end.setUTCDate(start.getUTCDate()+6);}if(p==='month'){start.setUTCDate(1);end.setUTCMonth(d.getUTCMonth()+1,0);}update({...criteria,from:start.toISOString().slice(0,10),to:end.toISOString().slice(0,10)});}
 function apply(e){e.preventDefault();if(draft.to<draft.from)return;if(draft.from!==criteria.from||draft.to!==criteria.to)setPeriod('custom');update(draft);setDraft(null);}
 const change=(key,value)=>setDraft(old=>({...old,[key]:value}));
 return <section className="booking-work-panel booking-report-panel"><Notice message={msg} onDismiss={()=>setMsg('')}/><Tabs value={criteria.kind} onChange={kind=>{if(!busy)update({...criteria,kind});}} items={[[ 'operations','Operasional'],...(owner?[['finance','Keuangan']]:[]),['customers','Pelanggan']]}/><Tabs value={period} onChange={choose} items={[[ 'today','Hari ini'],['week','Minggu ini'],['month','Bulan ini'],['custom','Kustom']]}/>
 <div className="booking-report-heading booking-report-top"><p>{criteria.from} – {criteria.to}</p><button type="button" className="booking-work-secondary" disabled={busy} onClick={()=>setDraft({...criteria})}><WorkIcon name="settings"/> Filter lanjutan</button></div>
 {result?<><div className="booking-report-result-heading"><h3>{result.title}</h3><p>{result.from} – {result.to} · {result.timezone}</p></div><div className="booking-report-summary"><Stats items={Array.isArray(result.resourceUsage)?result.summary.filter(([label])=>!label.startsWith('Penggunaan: ')):result.summary}/></div>{Array.isArray(result.resourceUsage)&&<ResourceUsage items={result.resourceUsage}/>}<div className="booking-report-exports" role="group" aria-label="Unduh laporan"><button type="button" className="booking-work-secondary" disabled={busy} onClick={()=>download('xlsx')}>Unduh Excel</button><button type="button" className="booking-work-secondary" disabled={busy} onClick={()=>download('pdf')}>Unduh PDF</button></div>{!result.rows.length?<Empty>Tidak ada data pada periode ini.</Empty>:<ReportRows doc={result} page={resultPage} onPage={setResultPage}/>}<p className="booking-report-result-note">{result.rows.length?result.rows.length.toLocaleString('id-ID')+' baris. Pratinjau maksimal 100; unduhan memakai seluruh hasil filter.':'0 baris ditemukan.'}</p></>:msg?<button type="button" className="booking-work-secondary" onClick={()=>update({...criteria})}>Coba lagi</button>:<PageSkeleton variant="report" compact/>}
 {draft&&<Modal title="Filter laporan" onClose={()=>setDraft(null)}><form className="booking-report-form" onSubmit={apply}><fieldset className="booking-report-filters"><div className="booking-report-grid booking-report-filter-grid"><label className="booking-report-from">Mulai tanggal<input type="date" value={draft.from} onChange={e=>change('from',e.target.value)} required/></label><label className="booking-report-to">Sampai tanggal<input type="date" min={draft.from} value={draft.to} onChange={e=>change('to',e.target.value)} required/></label><label className="booking-report-service">Layanan<select value={draft.serviceId} onChange={e=>change('serviceId',e.target.value)}><option value="">Semua</option>{cat.services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className="booking-report-resource">Sumber daya<select value={draft.resourceId} onChange={e=>change('resourceId',e.target.value)}><option value="">Semua</option>{resources.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label className="booking-report-status">Status<select value={draft.status} onChange={e=>change('status',e.target.value)}><option value="">Semua</option>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div></fieldset><button type="submit">Terapkan filter</button></form></Modal>}
 </section>;
}
