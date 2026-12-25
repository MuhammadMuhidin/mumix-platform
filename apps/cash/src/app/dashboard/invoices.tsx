import PaginationControls from "../components/pagination-controls";
import Link from "next/link";
import {formatMoney, type listInput} from "@/modules/finance/input";
import type {ListRow} from "@/modules/finance/queries";
import {PayInvoices, RowActions} from "./commands";
import {FinanceFilter} from "./filter";
const statuses = [
  {value:"", label:"Semua"}, {value:"OPEN", label:"Belum lunas"},
  {value:"OVERDUE", label:"Menunggak"}, {value:"PAID", label:"Lunas"},
  {value:"VOID", label:"Dibatalkan"}, {value:"UNPAID", label:"Belum jatuh tempo"},
];
const statusLabels: Record<string,string> = {OVERDUE:"Menunggak", UNPAID:"Belum jatuh tempo", PAID:"Lunas", VOID:"Dibatalkan"};
const dateFormat = new Intl.DateTimeFormat("id-ID",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
type Total = {status:string;count:number;amount:string};
type Month = {period:string;count:number;amount:string;overdue:string};
type Query = ReturnType<typeof listInput.parse>;
const isOpen = (row: ListRow) => ["UNPAID","OVERDUE"].includes(row.status);
export function InvoiceWorkspace({rows,writable,today,totals,months,query,hasNext}:{rows:ListRow[];writable:boolean;today:string;totals:Total[];months:Month[];query:Query;hasNext:boolean}){
  const count=(status:string)=>totals.filter(t=>!status || (status==="OPEN"?["UNPAID","OVERDUE"].includes(t.status):t.status===status)).reduce((sum,t)=>sum+t.count,0);
  const amount=(statuses:string[])=>formatMoney(totals.filter(t=>statuses.includes(t.status)).reduce((sum,t)=>sum+BigInt(t.amount),0n).toString());
  const href=(filter:string,page=1)=>"/dashboard/invoices?"+new URLSearchParams({filter,page:String(page),period:query.period,sort:query.sort,limit:String(query.limit)});
  const eligible=rows.filter(r=>isOpen(r)&&r.memberId);
  return <div className="cash-invoices">
    <div className="page-heading"><h1>Tagihan dan tunggakan</h1><p>Kelola tagihan dan pembayaran anggota.</p></div>
    {!writable&&<p className="notice">Langganan berakhir. Data dapat dibaca dan laporan dapat diunduh.</p>}
    <div className="cash-invoice-kpis" aria-label="Ringkasan tagihan">
      <div><small>Belum lunas</small><strong>{amount(["UNPAID","OVERDUE"])}</strong><small>{count("OPEN")} tagihan</small></div>
      <div><small>Total tunggakan</small><strong className="cash-negative">{amount(["OVERDUE"])}</strong><small>{count("OVERDUE")} tagihan</small></div>
    </div>
    {writable&&<div className="cash-invoice-toolbar">
      <Link className="button cash-invoice-create" href="/dashboard/contributions">+ Buat tagihan</Link>
      <PayInvoices rows={rows} today={today} mode="bulk"/>
    </div>}
    <FinanceFilter key={[query.filter,query.period,query.sort,query.limit].join(":")} view="invoices" q={query.q} filter={query.filter} sort={query.sort} period={query.period} limit={query.limit} options={statuses.filter(s=>s.value)} showPeriod/>
    <nav className="cash-invoice-status-tabs" aria-label="Status hasil">{statuses.map(s=><Link key={s.value} href={href(s.value)} aria-current={query.filter===s.value?"page":undefined}>{s.label} <span>{count(s.value)}</span></Link>)}</nav>
    <div className="cash-invoice-list-heading"><h2>Daftar tagihan</h2><small>{count(query.filter)} tagihan</small></div>
    {!rows.length?<div className="cash-customer-empty"><span aria-hidden="true">▤</span><strong>Belum ada tagihan</strong><p>Ubah filter atau buat tagihan dari jenis iuran.</p></div>:<div className="cash-invoice-list">
      <div className="cash-invoice-table-head" aria-hidden="true"><span>Anggota / iuran</span><span>Nominal</span><span>Jatuh tempo</span><span>Status</span><span>Tindakan</span></div>
      {rows.map(r=>{
        const payable=writable&&isOpen(r)&&Boolean(r.memberId);
        const extra=writable&&(isOpen(r)||(r.status==="VOID"&&Boolean(r.reissueRate&&r.reissueAmount)));
        const initials=r.label.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]??"").join("").toUpperCase();
        return <article className="cash-invoice-card" data-view="invoices" key={r.id}>
          <div className="cash-invoice-person"><span className="cash-invoice-avatar" aria-hidden="true">{initials||"?"}</span><div><h2>{r.label}</h2><small>{r.detail}</small></div></div>
          <strong className="cash-invoice-amount">{formatMoney(r.amount??"0")}</strong>
          <p className="cash-invoice-date"><span>Jatuh tempo: </span><time dateTime={r.day}>{dateFormat.format(new Date(r.day+"T00:00:00Z"))}</time></p>
          <div className="cash-invoice-state"><span className="cash-customer-status" data-status={r.status}>{statusLabels[r.status]??r.status}</span>{r.bookingId&&<small>Booking · belum bayar</small>}</div>
          {(payable||extra)&&<div className="cash-invoice-row-actions">
            {payable&&<PayInvoices rows={eligible} today={today} mode="member" memberId={r.memberId}/>}
            {extra&&(isOpen(r)?<details className="cash-invoice-more"><summary aria-label={"Tindakan lainnya · "+r.label}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg></summary><div className="cash-invoice-menu"><strong>Tindakan tagihan</strong><small>{r.label} · {r.code} · {formatMoney(r.amount??"0")}</small><RowActions view="invoices" row={r} today={today} write={writable}/></div></details>:<RowActions view="invoices" row={r} today={today} write={writable}/>)}
          </div>}
        </article>;
      })}
    </div>}
    {(query.page>1||hasNext)&&<PaginationControls page={query.page} previousHref={query.page>1?href(query.filter,query.page-1):undefined} nextHref={hasNext?href(query.filter,query.page+1):undefined}/>}
    {months.length>0&&<details className="cash-invoice-year"><summary>Rekap tagihan tahunan · {months[0].period.slice(0,4)}</summary><p>Rekap seluruh kas, tidak mengikuti pencarian atau status tagihan.</p><div className="table-wrap" tabIndex={0} role="region" aria-label="Rekap tagihan tahunan"><table><thead><tr><th>Bulan</th><th>Tagihan</th><th>Nominal</th><th>Menunggak per {today}</th></tr></thead><tbody>{months.map(m=><tr key={m.period}><th scope="row">{m.period}</th><td>{m.count}</td><td>{formatMoney(m.amount)}</td><td>{formatMoney(m.overdue)}</td></tr>)}</tbody></table></div></details>}
  </div>;
}
