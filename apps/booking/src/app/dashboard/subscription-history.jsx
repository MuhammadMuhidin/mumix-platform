'use client';
import {useEffect,useState} from 'react';
import {formatSubscriptionDate} from '../../domain/subscription-preview.mjs';
import PageSkeleton from '../components/page-skeleton';
function amount(value){return value==null?'Tidak tercatat':'Rp'+BigInt(value).toLocaleString('id-ID');}
export default function SubscriptionHistory({tenant}){
 const [page,setPage]=useState(1),[result,setResult]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const id=tenant?.id;
 useEffect(()=>{
  if(!id)return;
  const controller=new AbortController();
  fetch('/api/admin?'+new URLSearchParams({historyTenant:id,page:String(page)}),{cache:'no-store',signal:controller.signal})
   .then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error||'Gagal memuat riwayat');return j;})
   .then(j=>{if(!controller.signal.aborted)setResult(j);})
   .catch(e=>{if(!controller.signal.aborted)setError(e.message||'Gagal memuat riwayat');});
  return ()=>controller.abort();
 },[id,page,retry]);
 function navigate(next){setResult(null);setError('');setPage(next);}
 return <section className="booking-subscription-history" aria-label="Riwayat langganan">
  <h2>Riwayat langganan</h2>
  {!tenant?<p>Pilih pelanggan untuk melihat riwayat transaksi.</p>:<>
   <p>{tenant.name} — {tenant.subscription_count??0} transaksi tercatat</p>
   {error?<><p role="alert">{error}</p><button type="button" onClick={()=>{setError('');setResult(null);setRetry(v=>v+1);}}>Coba lagi</button></>:!result?<PageSkeleton variant="list" compact/>:!result.items.length?<p>Belum ada riwayat langganan pada halaman ini.</p>:<div className="booking-subscription-history-list">{result.items.map(item=><article className="booking-subscription-history-item" key={item.id}>
    <h3>{item.transaction_type}</h3>
    <dl className="booking-subscription-details">
     <div><dt>Tanggal transaksi</dt><dd>{item.activated_at?formatSubscriptionDate(item.activated_at):'Tidak tercatat'}</dd></div>
     <div><dt>Paket</dt><dd>{item.package_name||'Tidak tercatat'}</dd></div>
     <div><dt>Nominal</dt><dd>{amount(item.price)}</dd></div>
     <div><dt>Durasi</dt><dd>{item.duration_days==null?'Tidak tercatat':item.duration_days+' hari'}</dd></div>
     <div><dt>Awal periode</dt><dd>{formatSubscriptionDate(item.start_at)}</dd></div>
     <div><dt>Akhir periode</dt><dd>{formatSubscriptionDate(item.end_at)}</dd></div>
     <div><dt>Referensi</dt><dd>{item.reference}</dd></div>
    </dl>
   </article>)}</div>}
   {result&&(page>1||result.hasMore)&&<div className="booking-subscription-pagination"><button className="booking-work-secondary" type="button" disabled={page===1} onClick={()=>navigate(page-1)}>Sebelumnya</button><span>Halaman {page}</span><button className="booking-work-secondary" type="button" disabled={!result.hasMore} onClick={()=>navigate(page+1)}>Berikutnya</button></div>}
  </>}
 </section>;
}
