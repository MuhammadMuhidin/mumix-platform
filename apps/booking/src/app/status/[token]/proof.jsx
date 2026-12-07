'use client';
import {friendlyError} from '../../../domain/visible-polling.mjs';
import {useState,useRef} from 'react';
const money=n=>Number(n).toLocaleString('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0});
export default function Proof({token,amount,onSaved}){
 const [msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 const request=useRef(null),lock=useRef(false);
 async function submit(e){e.preventDefault();if(lock.current||amount<=0)return;lock.current=true;setBusy(true);setFailed(false);setMsg('');
 try{const fd=new FormData(e.currentTarget),file=fd.get('proof');if(!(file instanceof File)||file.size===0)throw Error('Pilih foto bukti pembayaran.');request.current??=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const r=await fetch('/api/status/'+token+'/proof',{method:'POST',headers:{'Content-Type':file.type,'X-Payment-Amount':String(amount),'X-Request-Key':request.current},body:file}),j=await r.json();if(!r.ok)throw Error(j.error);setMsg('Bukti diterima, menunggu verifikasi.');onSaved?.();}catch(e){setFailed(true);setMsg(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 return <form className="booking-private-form" onSubmit={submit} onChange={()=>{request.current=null;}}><h3>Kirim bukti pembayaran</h3><div className="booking-private-total"><small>Nominal yang harus ditransfer</small><strong>{money(amount)}</strong><small>Transfer sesuai nominal ini, lalu unggah bukti pembayaran.</small></div><label className="booking-precision-proof-upload">Foto bukti transfer (maksimal 5 MB)<input name="proof" type="file" accept="image/jpeg,image/png,image/webp" required disabled={busy}/></label><button disabled={busy||amount<=0}>{busy?'Mengirim…':'Kirim bukti pembayaran'}</button>{msg&&<p role={failed?'alert':'status'}>{msg}</p>}</form>;
}
