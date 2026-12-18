"use client";
import { useState, type FormEvent } from "react";
import { submitJson, submitWithCsrf } from "@/app/submit";
import { compressProof } from "@/app/dashboard/upload";
import { formatMoney } from "@/modules/finance/input";

type Option = { id: string; contribution: string; amount: string; period: string };
export function SelfServiceProof({ slug, initialCode = "", initialMonth = "" }: { slug: string; initialCode?: string; initialMonth?: string }) {
  const [code,setCode] = useState(initialCode);
  const [month,setMonth] = useState(initialMonth);
  const [rows,setRows] = useState<Option[] | null>(null);
  const [invoiceIds,setInvoiceIds] = useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [sent,setSent] = useState(false);
  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setMessage(""); setRows(null); setInvoiceIds([]); setSent(false);
    try {
      const result: { rows: Option[] } = await submitJson("/api/public/"+slug+"/proof-options",{ code,month });
      setRows(result.rows);
      if(result.rows.length===1) setInvoiceIds([result.rows[0].id]);
    } catch(e) { setMessage(e instanceof Error ? e.message : "Pencarian gagal."); }
    finally { setBusy(false); }
  }
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || !invoiceIds.length || sent) return;
    const selected = new FormData(event.currentTarget).get("file");
    if (!(selected instanceof File)) return;
    setBusy(true); setMessage("");
    try {
      const file = await compressProof(selected);
      if (file.size > 5242880) throw new Error("Gambar maksimal 5 MiB.");
      const response = await submitWithCsrf("/api/public/"+slug+"/proofs", {
        method:"POST",headers:{"Content-Type":file.type,"X-Proof-Invoices":invoiceIds.join(","),
          "X-Member-Code":encodeURIComponent(code.trim()),"X-Proof-Month":month},body:file,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Bukti belum diterima.");
      if (result?.submitted !== true) {
        throw new Error("Status pengiriman belum dapat dipastikan. Hubungi bendahara sebelum mengirim ulang.");
      }
      setSent(true);
    } catch(e) { setMessage(e instanceof Error ? e.message : "Pengiriman gagal."); }
    finally { setBusy(false); }
  }
  return <>
    <p>Masukkan kode anggota yang sudah Anda miliki, pilih tagihan yang dibayar, lalu kirim foto bukti transfer.</p>
    <form method="post" onSubmit={lookup} aria-label="Cari tagihan" aria-busy={busy}>
      <label>Kode anggota<input required maxLength={40} value={code} disabled={busy}
        onChange={e=>{setCode(e.target.value);setRows(null);setSent(false);}} /></label>
      <label>Periode (opsional)<input type="month" value={month} disabled={busy}
        onChange={e=>{setMonth(e.target.value);setRows(null);setSent(false);}} /></label>
      <button disabled={busy}>Cari tagihan</button>
    </form>
    {rows?.length===0 && <p>Tagihan yang dapat dikirimkan buktinya tidak ditemukan.</p>}
    {rows && rows.length>0 && !sent && <form method="post" encType="multipart/form-data" onSubmit={upload} aria-label="Kirim bukti" aria-busy={busy}>
      <fieldset disabled={busy}><legend>Tagihan yang dibayar</legend>
        {rows.map(row=><label key={row.id}><input type="checkbox" checked={invoiceIds.includes(row.id)}
          onChange={e=>setInvoiceIds(prev=>e.target.checked?[...prev,row.id]:prev.filter(id=>id!==row.id))}/>
          {row.contribution} · {row.period} · {formatMoney(row.amount)}</label>)}
      </fieldset>
      <p>Total dipilih: <strong>{formatMoney(rows.filter(row=>invoiceIds.includes(row.id)).reduce((sum,row)=>sum+BigInt(row.amount),0n).toString())}</strong></p>
      <label>Foto bukti transfer (JPEG/PNG, maks. 5 MiB)<input name="file" type="file" accept="image/jpeg,image/png" required disabled={busy}/></label>
      <button disabled={busy || !invoiceIds.length}>{busy ? "Memproses…" : "Kirim bukti"}</button>
    </form>}
    {sent && <output>Bukti diterima. Menunggu verifikasi bendahara.</output>}
    {message && <p role="alert">{message}</p>}
  </>;
}
