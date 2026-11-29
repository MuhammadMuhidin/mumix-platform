"use client";
import { useState, type FormEvent } from "react";
import { SelfServiceProof } from "./self-service";
import { submitJson } from "@/app/submit";
import { formatMoney } from "@/modules/finance/input";
import type { MemberInvoice } from "@/modules/transparency/members";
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
  if (selected) return <section><button type="button" className="secondary" onClick={()=>{setSelected(null);void load(page);}}>Kembali ke daftar tagihan</button><h2>Kirim bukti · {selected.member_name}</h2><SelfServiceProof key={selected.id} slug={slug} initialCode={selected.member_code} initialMonth={selected.period}/></section>;
  return <>
    <form method="post" onSubmit={submit} aria-label="Cari status pembayaran" aria-busy={busy}>
      <label>Periode<input type="month" value={month} disabled={busy} onChange={e=>{setMonth(e.target.value);setRows(null);}}/></label>
      <label>Cari anggota atau iuran<input maxLength={100} value={q} disabled={busy} onChange={e=>{setQ(e.target.value);setRows(null);}}/></label>
      <label><input type="checkbox" checked={overdue} disabled={busy} onChange={e=>{setOverdue(e.target.checked);setRows(null);}}/> Hanya tunggakan</label>
      <button disabled={busy}>Tampilkan</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    {rows&&<section><h2>Daftar tagihan</h2>
      {!rows.length&&<p>Tidak ada tagihan pada pencarian ini.</p>}
      <ul className="transaction-list">{rows.map(row=><li key={row.id} className="row">
        <span><strong>{row.member_name} · {row.member_code}</strong><small>{row.contribution} · {row.period} · {labels[row.status]}</small>
          {row.status==="PAID"&&<a href={"/api/public/"+slug+"/receipt?invoice="+row.id}>Unduh kuitansi PDF</a>}
          {selfService&&["UNPAID","OVERDUE"].includes(row.status)&&<button type="button" className="secondary" onClick={()=>setSelected(row)}>Kirim bukti</button>}</span>
        <strong>{formatMoney(row.amount)}</strong></li>)}</ul>
      <div className="actions"><button disabled={busy||page<=1} onClick={()=>void load(page-1)}>Sebelumnya</button><button disabled={busy||!hasNext} onClick={()=>void load(page+1)}>Berikutnya</button></div>
    </section>}
  </>;
}
