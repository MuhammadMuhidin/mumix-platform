import Link from "next/link";
import {redirect} from "next/navigation";
import {requirePage,sessionToken} from "@/shared/page-auth";
import {queue} from "@/modules/payment/service";
import Pagination from "@/app/components/pagination";
import {pageNumber} from "@/shared/pagination";
import QueueNotice from "@/app/components/queue-notice";
const amount=(n:bigint)=>"Rp"+n.toLocaleString("id-ID");
export default async function Orders({searchParams}:{searchParams:Promise<{q?:string;pending?:string;history?:string}>}){
 const actor=await requirePage();
 if(actor.role==="ADMIN")redirect("/admin");
 const {q="",pending,history}=await searchParams;
 const result=await queue(await sessionToken(),q,pageNumber(pending),pageNumber(history));
 return <><Link href="/dashboard">← Dashboard</Link><div className="summary"><div className="page-heading"><p className="eyebrow">Kasir & transaksi</p><h1>Pesanan</h1><p>Pantau antrean dan transaksi outlet.</p></div>{actor.entitled?<Link className="cta" href="/dashboard/orders/new">Buat pesanan</Link>:null}</div><form className="summary"><label className="label">Cari nomor, meja atau nama<input name="q" defaultValue={q} maxLength={100}/></label><button>Cari</button></form>
 {(actor.entitled||result.pending.length>0)?<>{actor.entitled?<QueueNotice latest={result.latest}/>:null}<h2>{actor.entitled?"Menunggu pembayaran":"Pembayaran yang perlu direkonsiliasi"}</h2>{result.pending.length===0?<div className="empty-state">Belum ada pesanan menunggu pembayaran.</div>:null}<div className="grid">{result.pending.map(o=><Link className="panel order-card" key={o.id} href={"/dashboard/orders/"+o.id}><div className="summary"><strong>#{o.number.toString().padStart(3,"0")} · {o.table_name}</strong><strong>{amount(o.total)}</strong></div><p>{o.guest_name??"Tanpa nama"} · {o.created_at.toLocaleString("id-ID",{timeZone:result.timezone})}</p><span className={"badge "+(o.payment_started_at?"warning":o.lock_owner?"neutral":"")}>{o.payment_started_at?"Penerimaan dana dimulai":o.lock_owner?"Dalam proses kasir":"Belum dibayar"}</span></Link>)}</div><Pagination base="/dashboard/orders" param="pending" query={{q,history}} data={result.pendingWindow}/></>:<p className="muted">Langganan kedaluwarsa. Riwayat tersedia untuk dibaca.</p>}
 <h2>Riwayat transaksi</h2>{result.history.length===0?<p>Belum ada transaksi.</p>:null}<section className="panel scroll"><table className="responsive-table"><thead><tr><th>Pesanan</th><th>Status</th><th>Total</th></tr></thead><tbody>{result.history.map(o=><tr key={o.id}><td data-label="Pesanan"><Link href={"/dashboard/orders/"+o.id}>#{o.number.toString().padStart(3,"0")} · {o.table_name}</Link><div className="small muted">{o.created_at.toLocaleDateString("id-ID",{timeZone:result.timezone})}</div></td><td data-label="Status"><span className={"badge "+(o.status==="PAID"?"":o.status==="EXPIRED"?"neutral":"danger")}>{o.status==="PAID"?"Lunas":o.status==="EXPIRED"?"Kedaluwarsa":"Dibatalkan"}</span></td><td data-label="Total">{amount(o.total)}</td></tr>)}</tbody></table><Pagination base="/dashboard/orders" param="history" query={{q,pending}} data={result.historyWindow}/></section></>;
}
