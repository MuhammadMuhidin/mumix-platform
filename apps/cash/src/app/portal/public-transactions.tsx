"use client";
import { useState } from "react";
import { formatMoney } from "@/modules/finance/input";
import { dateLabel,reportLabels } from "@/modules/report/labels";
import type { PublicData } from "@/modules/transparency/dto";
export function PublicTransactions({transactions}:{transactions:NonNullable<PublicData["transactions"]>}) {
 const [q,setQ]=useState("");
 const [direction,setDirection]=useState("");
 const rows=transactions.filter(e=>(!direction||e.direction===direction)&&[e.description,reportLabels[e.kind],e.day,e.amount].filter(Boolean).join(" ").toLowerCase().includes(q.trim().toLowerCase()));
 return <>
 <label>Cari transaksi yang ditampilkan<input value={q} maxLength={100} onChange={e=>setQ(e.target.value)}/></label>
 <label>Jenis transaksi<select value={direction} onChange={e=>setDirection(e.target.value)}><option value="">Semua</option><option value="INCOME">Pemasukan</option><option value="EXPENSE">Pengeluaran</option></select></label>
 {rows.length?<ul className="transaction-list">{rows.map((entry,index)=><li key={index} className="row"><span><strong>{reportLabels[entry.direction]}</strong><small>{reportLabels[entry.kind]} · {dateLabel(entry.day)}</small>{entry.description&&<small>{entry.description}</small>}</span><strong>{formatMoney(entry.amount)}</strong></li>)}</ul>:<p>Belum ada transaksi yang sesuai.</p>}
 </>;
}
