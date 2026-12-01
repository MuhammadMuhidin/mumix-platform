"use client";
import { useState, type FormEvent } from "react";
import { SelfServiceProof } from "./self-service";
import { submitJson } from "@/app/submit";
import { formatMoney } from "@/modules/finance/input";
import type { MemberInvoice } from "@/modules/transparency/members";
const monthFormat=new Intl.DateTimeFormat("id-ID",{month:"long",year:"numeric",timeZone:"UTC"});
function displayPeriod(period:string){const date=new Date(period.slice(0,7)+"-01T00:00:00Z");return Number.isNaN(date.getTime())?period:monthFormat.format(date);}
const labels: Record<string,string>={PAID:"Lunas",PENDING:"Menunggu verifikasi",OVERDUE:"Menunggak",UNPAID:"Belum lunas"};
export function MemberDirectory({slug, selfService=false}: {slug:string;selfService?:boolean}) {
  const [month,setMonth]=useState(""),[q,setQ]=useState(""),[overdue,setOverdue]=useState(false);
  const [rows,setRows]=useState<MemberInvoice[] | null>(null),[page,setPage]=useState(1),[hasNext,setHasNext]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [selected,setSelected]=useState<MemberInvoice|null>(null);
  async function load(next:number) {
    if(busy)return;setBusy(true);setError("");setRows(null);
    try {
      const result: { rows:MemberInvoice[]; hasNext:boolean }=await submitJson("/api/public/"+slug+"/members",{month,q,overdue,page:next});
      setRows(result.rows);setHasNext(result.hasNext);setPage(next);
    } catch(e){setError(e instanceof Error?e.message:"Pencarian gagal.");}
    finally{setBusy(false);}
  }
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();void load(1);}
  if (selected) return <section className="cash-public-proof"><button type="button" className="secondary" onClick={()=>{setSelected(null);void load(page);}}>Kembali ke daftar tagihan</button><h2>Kirim bukti · {selected.member_name}</h2><SelfServiceProof key={selected.id} slug={slug} initialCode={selected.member_code} initialMonth={selected.period}/></section>;
  return <>
    <form className="cash-public-search" method="post" onSubmit={submit} aria-label="Cari status pembayaran" aria-busy={busy}>
      <label>Periode<input type="month" value={month} disabled={busy} onChange={e=>{setMonth(e.target.value);setRows(null);}}/></label>
      <label>Cari anggota atau iuran<input placeholder="Nama, kode atau iuran" maxLength={100} value={q} disabled={busy} onChange={e=>{setQ(e.target.value);setRows(null);}}/></label>
      <label className="cash-public-toggle"><input type="checkbox" checked={overdue} disabled={busy} onChange={e=>{setOverdue(e.target.checked);setRows(null);}}/> Hanya tunggakan</label>
      <button disabled={busy}>{busy?"Memuat…":"Tampilkan"}</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    {busy&&<div className="mumix-skeleton mumix-skeleton-compact" role="status" aria-label="Memuat tagihan"><div className="mumix-skeleton-content">{[1,2,3].map(n=><div className="mumix-skeleton-panel" key={n}><div className="mumix-skeleton-line mumix-skeleton-short"/><div className="mumix-skeleton-line"/><div className="mumix-skeleton-field"/></div>)}</div></div>}
    {!busy&&!rows&&!error&&<div className="cash-public-empty"><strong>Cari status pembayaran</strong><p>Pilih periode atau masukkan nama anggota, lalu tekan Tampilkan.</p></div>}
    {rows&&<section className="cash-public-results"><div className="cash-public-results-heading"><h2>Daftar tagihan</h2><small>{rows.length} tagihan · Halaman {page}</small></div>
      {!rows.length&&<p>Tidak ada tagihan pada pencarian ini.</p>}
      <ul className="cash-public-list">{rows.map(row=><li key={row.id} className="cash-public-card">
        <div className="cash-invoice-person"><span className="cash-invoice-avatar" aria-hidden="true">{row.member_name.trim().slice(0,2).toUpperCase()||"?"}</span><div><strong>{row.member_name}</strong><small>{row.member_code} · {row.contribution}</small></div></div><strong className="cash-invoice-amount">{formatMoney(row.amount)}</strong>
        <small>Periode: {displayPeriod(row.period)}</small><span className="cash-customer-status" data-status={row.status}>{labels[row.status]}</span>
        {row.status==="PAID"&&<a className="button secondary cash-public-card-action" href={"/api/public/"+slug+"/receipt?invoice="+row.id}>Unduh kuitansi PDF</a>}
        {selfService&&["UNPAID","OVERDUE"].includes(row.status)&&<button type="button" className="cash-public-card-action" onClick={()=>setSelected(row)}>Kirim bukti</button>}</li>)}</ul>
      {(page>1||hasNext)&&<nav className="cash-public-pagination" aria-label="Halaman tagihan"><button type="button" className="secondary" disabled={busy||page<=1} onClick={()=>void load(page-1)}>Sebelumnya</button><span>Halaman {page}</span><button type="button" className="secondary" disabled={busy||!hasNext} onClick={()=>void load(page+1)}>Berikutnya</button></nav>}
    </section>}
  </>;
}
