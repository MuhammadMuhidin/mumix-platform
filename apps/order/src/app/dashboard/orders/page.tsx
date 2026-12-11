import Link from "next/link";
import {redirect} from "next/navigation";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {queue} from "@/modules/payment/service";
import Pagination from "@/app/components/pagination";
import {pageNumber} from "@/shared/pagination";
import QueueNotice from "@/app/components/queue-notice";
const amount=(n:bigint)=>"Rp"+n.toLocaleString("id-ID");
export default async function Orders({searchParams}:{searchParams:Promise<{q?:string;pending?:string;history?:string;cancel?:string;date?:string;tab?:string}>}){
 const actor=await requirePage();
 if(actor.role==="ADMIN")redirect("/admin");
 const {q="",pending,history,cancel,date,tab}=await searchParams;
 const owner=actor.role==="OWNER",historyOnly=owner&&(tab==="riwayat"||(!tab&&Boolean(date||history)));
 const result=await queue(await sessionToken("customer"),q,pageNumber(pending),pageNumber(history),date,owner?(historyOnly?"history":"pending"):"all");
 const dateParam=date==="yesterday"?"yesterday":date&&date!=="today"&&result.selectedDate===date?date:undefined;
 const historyUrl=(value?:string)=>{const params=new URLSearchParams();if(q)params.set("q",q);if(pending)params.set("pending",pending);if(value)params.set("date",value);if(owner)params.set("tab","riwayat");const query=params.toString();return "/dashboard/orders"+(query?"?"+query:"")+"#riwayat";};
 return <div className="order-owner stack">{!owner?<Link href="/dashboard">← Dashboard</Link>:null}<div className="order-page-heading"><div className="page-heading"><p className="eyebrow">Kasir & transaksi</p><h1>Pesanan</h1><p>Pantau antrean dan transaksi outlet.</p></div>{actor.entitled?<Link className="cta" href="/dashboard/orders/new">Buat pesanan</Link>:null}</div>{cancel==="success"?<p role="status" className="success-message">Pesanan berhasil dibatalkan.</p>:cancel==="error"?<p role="alert" className="error">Pesanan gagal dibatalkan. Periksa status pesanan sebelum mencoba lagi.</p>:null}{owner?<nav className="owner-tabs" aria-label="Bagian pesanan"><Link href={"/dashboard/orders?"+new URLSearchParams({tab:"antrean",...(q?{q}:{})})} aria-current={!historyOnly?"page":undefined}>Antrean ({result.pendingWindow.count})</Link><Link href={historyUrl(dateParam)} aria-current={historyOnly?"page":undefined}>Riwayat transaksi</Link></nav>:null}<form className="order-search-form">{owner?<input type="hidden" name="tab" value={historyOnly?"riwayat":"antrean"}/>:null}{dateParam?<input type="hidden" name="date" value={dateParam}/>:null}<label className="label">Cari nomor, meja atau nama<input name="q" defaultValue={q} maxLength={100}/></label><button>Cari</button></form>
 {!historyOnly?((actor.entitled||result.pending.length>0)?<>{actor.entitled?<QueueNotice key={actor.account_id} accountId={actor.account_id} latest={result.latest}/>:null}<h2>{actor.entitled?"Menunggu pembayaran":"Pembayaran yang perlu direkonsiliasi"}</h2>{result.pending.length===0?<div className="empty-state">Belum ada pesanan menunggu pembayaran.</div>:null}<div className="grid">{result.pending.map(o=><Link className="panel order-card" key={o.id} href={"/dashboard/orders/"+o.id}><div className="summary"><strong>#{o.number.toString().padStart(3,"0")} · {o.table_name}</strong><strong>{amount(o.total)}</strong></div><p>{o.guest_name??"Tanpa nama"} · {o.created_at.toLocaleString("id-ID",{timeZone:result.timezone})}</p><span className={"badge "+(o.payment_started_at?"warning":o.lock_owner?"neutral":"")}>{o.payment_started_at?"Penerimaan dana dimulai":o.lock_owner?"Dalam proses kasir":"Belum dibayar"}</span></Link>)}</div>{result.pendingWindow.pages>1?<Pagination base="/dashboard/orders" param="pending" query={{q,history,date:dateParam,tab:owner?"antrean":undefined}} data={result.pendingWindow}/>:null}</>:<p className="muted">Langganan kedaluwarsa. Riwayat tersedia untuk dibaca.</p>):null}
 {(!owner||historyOnly)?<section id="riwayat" className="order-history stack" aria-labelledby="order-history-title">
  <h2 id="order-history-title">Riwayat transaksi</h2>
  <div className="panel order-history-filters">
   <nav className="order-history-days" aria-label="Tanggal riwayat">
    <Link href={historyUrl()} aria-current={!dateParam?"page":undefined}>Hari ini</Link>
    <Link href={historyUrl("yesterday")} aria-current={dateParam==="yesterday"?"page":undefined}>Kemarin</Link>
   </nav>
   <form className="order-history-date" action="/dashboard/orders#riwayat">
    {owner?<input type="hidden" name="tab" value="riwayat"/>:null}{q?<input type="hidden" name="q" value={q}/>:null}{pending?<input type="hidden" name="pending" value={pending}/>:null}
    <label className="label">Pilih tanggal<input type="date" name="date" defaultValue={result.selectedDate} key={result.selectedDate} max={result.today} required/></label><button type="submit">Tampilkan</button>
   </form>
   <p className="small muted">Berdasarkan tanggal pesanan · {new Date(result.selectedDate+"T00:00:00Z").toLocaleDateString("id-ID",{dateStyle:"long",timeZone:"UTC"})}</p>
   <div className="order-history-stats"><div><span className="small">Transaksi lunas</span><strong>{result.historySummary._count.toLocaleString("id-ID")}</strong></div><div><span className="small">Total transaksi lunas</span><strong>{amount(result.historySummary._sum.total??0n)}</strong></div></div>
  </div>
  {result.history.length===0?<div className="empty-state">Belum ada transaksi pada tanggal ini.</div>:<div className="order-history-list" aria-label="Daftar transaksi">{result.history.map(o=><Link className="order-history-row" key={o.id} href={"/dashboard/orders/"+o.id}><div className="order-history-identity"><strong>#{o.number.toString().padStart(3,"0")} · {o.table_name??"Bawa pulang"}</strong><span className="small muted">{o.created_at.toLocaleTimeString("id-ID",{timeZone:result.timezone,hour:"2-digit",minute:"2-digit"})}{o.guest_name?" · "+o.guest_name:""}</span></div><div className="order-history-value"><strong>{amount(o.total)}</strong><span className={"badge "+(o.status==="PAID"?"":o.status==="EXPIRED"?"neutral":"danger")}>{o.status==="PAID"?"Lunas":o.status==="EXPIRED"?"Kedaluwarsa":"Dibatalkan"}</span></div></Link>)}</div>}
  {result.historyWindow.pages>1?<Pagination base="/dashboard/orders" param="history" query={{q,pending,date:dateParam,tab:owner?"riwayat":undefined}} data={result.historyWindow}/>:null}
 </section>:null}</div>;
}
