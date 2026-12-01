"use client";
import { useState, useRef, useId, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { FinanceView } from "@/modules/finance/input";
import { submitJson } from "@/app/submit";

export function FinanceFilter({ view, q, filter, sort, period, limit, options, showPeriod }: {
  view: FinanceView; q: string; filter: string; sort: string; period: string; limit: number;
  options: { value: string; label: string }[]; showPeriod: boolean;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const router = useRouter();
  const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),title=useId();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await submitJson("/api/customer/search", { view, q: String(data.get("q") ?? "") });
      const params = new URLSearchParams({ filter: String(data.get("filter") ?? ""), sort: String(data.get("sort") ?? "desc"), period: String(data.get("period") ?? ""), limit: String(data.get("limit") ?? limit) });
      router.push("/dashboard/" + view + "?" + params);
      router.refresh();
      dialog.current?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pencarian gagal.");
    } finally {
      setBusy(false);
    }
  }
  return <form method="post" action="/api/customer/search" className="cash-customer-filter-quick" onSubmit={submit} aria-label="Filter hasil" aria-busy={busy}>
    <label>Cari<input name="q" type="search" placeholder="Cari nama atau keterangan…" defaultValue={q} maxLength={100} /></label>
    <button type="button" className="secondary" ref={trigger} onClick={()=>dialog.current?.showModal()}>Filter</button>
    <button disabled={busy}>Terapkan</button>
    <dialog className="cash-customer-dialog" ref={dialog} aria-labelledby={title} onClose={()=>trigger.current?.focus()}><div className="row"><h2 id={title}>Filter lanjutan</h2><button type="button" className="secondary" onClick={()=>dialog.current?.close()}>Tutup</button></div>
    {options.length > 0 && <label>Status atau jenis<select name="filter" defaultValue={filter}><option value="">Semua</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    {showPeriod && <label>Bulan<input type="month" name="period" defaultValue={period} /></label>}
    <label>Urutan<select name="sort" defaultValue={sort}><option value="asc">Menaik</option><option value="desc">Menurun</option></select></label>
    <label>Jumlah per halaman<select name="limit" defaultValue={String(limit)}>{[...new Set([15,30,50,limit])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    <button disabled={busy}>Terapkan filter</button>{error&&<span role="alert">{error}</span>}</dialog>
    {error && <span role="alert">{error}</span>}
  </form>;
}
