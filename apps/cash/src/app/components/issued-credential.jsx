"use client";
import {useState} from "react";
/** @param {{credential:string,onDismiss:()=>void}} props */
export default function IssuedCredential({credential,onDismiss}){
 const [visible,setVisible]=useState(false),[message,setMessage]=useState("");
 return <section className="panel" role="region" aria-label="Kata sandi sementara">
  <h3>Kata sandi sementara</h3><p>Berlaku 24 jam. Salin dan kirim secara privat; kata sandi tidak dapat dilihat kembali setelah ditutup.</p>
  <p style={{overflowWrap:"anywhere",fontFamily:"monospace"}}>{visible?credential:"••••••••••••••••"}</p>
  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" className="secondary" onClick={()=>setVisible(v=>!v)}>{visible?"Sembunyikan":"Tampilkan"}</button><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(credential);setMessage("Kata sandi disalin.");}catch{setVisible(true);setMessage("Salin secara manual.");}}}>Salin kata sandi</button><button type="button" className="secondary" onClick={onDismiss}>Tutup</button></div>
  {message&&<p role="status">{message}</p>}
 </section>;
}
