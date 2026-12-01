import Link from "next/link";
import {protectedPage} from "@/shared/page-auth";
import {customerExperience} from "@/modules/finance/customer-experience";
import {formatMoney} from "@/modules/finance/input";
import {dateLabel} from "@/modules/report/labels";
import Onboarding from "../components/onboarding";
import {FinanceAttemptScope} from "../finance-attempt";
import {ActionForm} from "../forms";
import {CustomerModal} from "./customer-controls";

export const entitlementLabel={ACTIVE:"Aktif",PENDING:"Menunggu aktivasi",EXPIRED:"Kedaluwarsa",REVOKED:"Dicabut"};
type Data=Awaited<ReturnType<typeof customerExperience>>;
export function QuickTransactions({data}:{data:Pick<Data,"categories"|"today">}){
 return <div className="cash-customer-actions">{(["INCOME","EXPENSE"] as const).map(direction=>{
  const income=direction==="INCOME",label=income?"Pemasukan":"Pengeluaran",options=data.categories.filter(c=>c.direction===direction).map(c=>({value:c.id,label:c.name}));
  return <CustomerModal key={direction} label={(income?"+ ":"− ")+label} tone={income?"income":"expense"}>{options.length?<ActionForm path="/api/customer/finance" label={"Simpan "+label.toLowerCase()} fixed={{action:"DIRECT"}} idempotent successMessage={label+" berhasil dicatat."} fields={[{name:"categoryId",label:"Kategori",options},{name:"amount",label:"Nominal (rupiah)"},{name:"date",label:"Tanggal efektif",type:"date",value:data.today},{name:"note",label:"Keterangan"}]}/>:<p>Belum ada kategori {label.toLowerCase()}. <Link href="/dashboard/categories">Tambah kategori</Link></p>}</CustomerModal>
 })}</div>
}
export async function CashOverview({active=false}:{active?:boolean}){
 const d=await protectedPage(customerExperience);
 const maximum=d.monthly.reduce((max,m)=>[BigInt(m.income),BigInt(m.expense)].reduce((a,b)=>a>b?a:b,max),1n);
 const height=(value:string)=>Number(BigInt(value)*100n/maximum);
 return <FinanceAttemptScope scope={d.retryScope}>
  <div className="cash-customer-balance"><p>Saldo kas saat ini</p><strong>{formatMoney(d.balance)}</strong><small>Per {dateLabel(d.today)} · {d.timezone}</small><div><Link href="/dashboard/ledger?filter=INCOME"><span>Pemasukan bulan ini</span><b>{formatMoney(d.income)}</b></Link><Link href="/dashboard/ledger?filter=EXPENSE"><span>Pengeluaran bulan ini</span><b>{formatMoney(d.expense)}</b></Link></div></div>
  <div className="cash-customer-kpis">{[{label:"Anggota aktif",value:String(d.members),href:"/dashboard/members?filter=ACTIVE"},{label:"Tunggakan",value:formatMoney(d.arrears),href:"/dashboard/invoices?filter=OVERDUE"},{label:"Tagihan lunas bulan ini",value:d.paid+" dari "+d.billed,href:"/dashboard/invoices?filter=PAID&period="+d.today.slice(0,7)},{label:"Bukti menunggu",value:String(d.proofs),href:"/dashboard/proofs?filter=PENDING"}].map(m=><Link key={m.label} href={m.href}><span>{m.label}</span><strong>{m.value}</strong></Link>)}</div>
  {active&&<section><h2>Pintasan bendahara</h2><QuickTransactions data={d}/><div className="cash-customer-actions"><Link className="button secondary" href="/dashboard/invoices">Catat pembayaran</Link><Link className="button secondary" href="/dashboard/reports">Buka laporan</Link></div></section>}
  {active&&<Onboarding title="Siapkan kas Anda" steps={d.steps}/>}
  <section><h2>Arus kas 6 bulan terakhir</h2><div className="cash-customer-chart" role="img" aria-label={d.monthly.map(m=>m.month+": pemasukan "+formatMoney(m.income)+", pengeluaran "+formatMoney(m.expense)).join("; ")}>{d.monthly.map(m=><div key={m.month}><div className="cash-customer-bars"><i style={{height:Math.max(0,height(m.income))+"%"}}/><i style={{height:Math.max(0,height(m.expense))+"%"}}/></div><small>{new Intl.DateTimeFormat("id-ID",{month:"short",timeZone:"UTC"}).format(new Date(m.month+"-01T00:00:00Z"))}</small></div>)}</div><p className="cash-customer-legend">● Pemasukan <span>● Pengeluaran</span></p></section>
  <section><div className="row"><h2>Transaksi terbaru</h2><Link href="/dashboard/ledger">Lihat semua</Link></div>{d.recent.length?d.recent.map(r=><div className="cash-customer-recent" key={r.id}><span className={"cash-customer-direction "+(r.direction==="INCOME"?"income":"expense")}>{r.direction==="INCOME"?"↙":"↗"}</span><div><b>{r.label}</b><small>{dateLabel(r.day)}</small></div><strong className={r.direction==="INCOME"?"cash-positive":"cash-negative"}>{r.direction==="INCOME"?"+":"−"}{formatMoney(r.amount)}</strong></div>):<p className="empty">Belum ada transaksi efektif. Catat pemasukan atau pengeluaran untuk memulai.</p>}</section>
 </FinanceAttemptScope>
}
