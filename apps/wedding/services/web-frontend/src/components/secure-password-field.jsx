"use client";
import {useId,useRef,useState} from "react";
/**
 * Password fields share presentation only. Product services own all validation.
 * @param {{label:string,name?:string,autoComplete?:string,minLength?:number,maxLength?:number,required?:boolean,defaultValue?:string,temporary?:boolean}} props
 */
export default function SecurePasswordField({label,name="password",autoComplete="new-password",minLength,maxLength=128,required=true,defaultValue="",temporary=false}){
 const id=useId(), input=useRef(null);
 const [visible,setVisible]=useState(false),[notice,setNotice]=useState("");
 function generate(){
  if(!input.current)return;
  input.current.value=Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,"0")).join("");
  setNotice("Kata sandi sementara acak dibuat.");
 }
 async function copy(){
  if(!input.current?.value)return;
  try{await navigator.clipboard.writeText(input.current.value);setNotice("Disalin. Kirim secara privat hanya setelah akun berhasil disimpan.");}
  catch{setNotice("Gagal menyalin. Tampilkan dan salin secara manual.");}
 }
 return <div className="mumix-password-field">
  <label htmlFor={id}>{label}</label>
  <div style={{display:"flex",alignItems:"center",gap:8}}>
   <input ref={input} id={id} name={name} type={visible?"text":"password"} required={required} autoComplete={autoComplete} minLength={minLength} maxLength={maxLength} defaultValue={defaultValue} autoCapitalize="none" spellCheck={false} style={{minWidth:0,flex:1}}/>
   <button type="button" className="secondary" style={{width:"auto",flexShrink:0,padding:"8px"}} aria-controls={id} aria-label={(visible?"Sembunyikan ":"Tampilkan ")+label.toLowerCase()} aria-pressed={visible} onClick={()=>setVisible(v=>!v)}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
     {visible?<><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.8 10.8 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.7M6.4 6.4C3.6 8.4 2 12 2 12s4 7 10 7a10.8 10.8 0 0 0 5.6-1.8"/></>:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>}
    </svg>
   </button>
  </div>
  {temporary&&<><div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:8}}><button type="button" className="secondary" onClick={generate}>Buat otomatis</button><button type="button" className="secondary" onClick={copy}>Salin</button></div><small>Gunakan kata sandi acak. Berlaku 24 jam; kirim secara privat.</small>{notice&&<p role="status">{notice}</p>}</>}
 </div>;
}
