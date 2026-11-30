'use client';
import {useEffect,useState} from 'react';
import Proof from './proof';
import Changes from './changes';
import QR from '../../components/qr';
const labels={held:'Menunggu pembayaran',proof_pending:'Menunggu verifikasi',approval_pending:'Menunggu persetujuan',correction:'Perbaiki pembayaran',confirmed:'Terkonfirmasi',checked_in:'Hadir',completed:'Selesai',cancelled:'Dibatalkan',rejected:'Ditolak',expired:'Kedaluwarsa',no_show:'Tidak hadir'};
const money=n=>Number(n).toLocaleString('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0});
export default function Status({token}){const [data,setData]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let stopped=false;async function load(){try{const r=await fetch('/api/status/'+token,{cache:'no-store'}),j=await r.json();if(stopped)return;if(!r.ok){setData(null);setError(j.error);return;}setData(j);setError('');}catch{if(!stopped)setError('Koneksi terganggu; mencoba lagi');}}load();const id=setInterval(load,5000);return()=>{stopped=true;clearInterval(id);};},[token]);
 if(!data)return <section role="status">{error||'Memuat reservasi…'}</section>;
 const d=data,fmt=x=>new Date(x).toLocaleString('id-ID',{timeZone:d.timezone,dateStyle:'medium',timeStyle:'short'});
 return <><section><h1>{d.tenantName}</h1><h2>{labels[d.status]}</h2><p>{d.service} · {d.customerName}</p><p>{fmt(d.start)} – {fmt(d.end)} ({d.timezone})</p><p>{d.participants} peserta · {d.allocations.map(x=>x.name).join(', ')}</p><p>Nomor reservasi: {d.id}</p>{d.holdUntil&&['held','correction','approval_pending'].includes(d.status)&&<p>Batas pengajuan: {fmt(d.holdUntil)}</p>}<p>Simpan tautan ini untuk memantau status secara privat.</p></section><section><h2>Pembayaran</h2><p>Total: {money(d.total)}</p><p>DP / pembayaran awal: {money(d.upfront)}</p><p>Dana diterima: {money(d.received)}</p><p>Refund: {money(d.refunded)}</p>{['held','correction','proof_pending'].includes(d.status)&&d.method?.kind==='bank'&&<p>{d.method.label}: {d.method.details.bank} {d.method.details.accountNumber} a.n. {d.method.details.accountName}</p>}{d.proofs.map(p=><p key={p.id}>{money(p.amount)} · {p.status} {p.reason||''}</p>)}</section>{['held','correction'].includes(d.status)&&d.upfront>d.received&&<Proof token={token} amount={d.upfront-d.received}/>}{d.checkinCode&&<section><h2>Kode check-in</h2><p>Tunjukkan kepada operator saat datang.</p><QR value={d.checkinCode} label="QR check-in"/><p><code>{d.checkinCode}</code></p></section>}<Changes token={token} data={d}/><p role="status">{error}</p></>;
}
