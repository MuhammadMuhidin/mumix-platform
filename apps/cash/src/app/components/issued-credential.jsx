"use client";
import {useState} from "react";
/** @param {{credential:string,onDismiss:()=>void}} props */
export default function IssuedCredential({credential,onDismiss}){
 const [visible,setVisible]=useState(false),[message,setMessage]=useState("");
 return <section className="panel mumix-issued-credential" role="region" aria-label="Kata sandi sementara" style={{display:"grid",gap:10,minWidth:0,maxWidth:"100%",boxSizing:"border-box"}}>
  <h3 style={{margin:0}}>Kata sandi sementara</h3>
  <p style={{margin:0}}>Berlaku 24 jam. Gunakan bersama email pada halaman masuk; pelanggan wajib membuat kata sandi baru. Salin dan kirim secara privat. Kata sandi tidak dapat dilihat kembali setelah ditutup.</p>
  <p aria-label="Nilai kata sandi sementara" style={{margin:0,overflowWrap:"anywhere",fontFamily:"monospace",minHeight:"2.75rem",padding:"10px",border:"1px solid #cbd5df",borderRadius:8,boxSizing:"border-box",minWidth:0}}>{visible?credential:"••••••••••••••••"}</p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,minWidth:0}}>
   <button type="button" className="secondary" aria-pressed={visible} style={{minWidth:0,whiteSpace:"normal",paddingInline:8}} onClick={e=>{e.preventDefault();e.stopPropagation();setVisible(v=>!v);}}>{visible?"Sembunyikan":"Tampilkan"}</button>
   <button type="button" style={{minWidth:0,whiteSpace:"normal",paddingInline:8}} onClick={async e=>{e.preventDefault();e.stopPropagation();try{await navigator.clipboard.writeText(credential);setMessage("Kata sandi disalin.");}catch{setVisible(true);setMessage("Salin secara manual.");}}}>Salin kata sandi</button>
   <button type="button" className="secondary" style={{gridColumn:"1 / -1"}} onClick={e=>{e.preventDefault();e.stopPropagation();setVisible(false);setMessage("");onDismiss();}}>Tutup</button>
  </div>
  {message&&<p role="status">{message}</p>}
 </section>;
}
