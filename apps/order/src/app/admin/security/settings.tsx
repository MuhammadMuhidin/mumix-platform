"use client";
import {useRef,useState,type FormEvent} from "react";
import SecurePasswordField from "../../components/secure-password-field";
import {qrMatrix} from "@/modules/table/qr";
export default function TotpSettings({enabled,keyConfigured}:{enabled:boolean;keyConfigured:boolean}){
 const submitting=useRef(false),[pending,setPending]=useState<{secret:string;uri:string;enrollmentId:string}|null>(null),[codes,setCodes]=useState<string[]|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(submitting.current)return;submitting.current=true;setBusy(true);setError("");
  const form=e.currentTarget,operation=enabled?"disable":pending?"enable":"begin";
  try{
   const payload=new FormData(form);payload.set("operation",operation);if(pending)payload.set("enrollmentId",pending.enrollmentId);
   const response=await fetch("/api/admin/totp",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(payload))});
   const result=await response.json();
   if(!response.ok){setError(result.error||"Verifikasi gagal.");return;}
   if(operation==="begin"&&result.secret&&result.uri&&result.enrollmentId){setPending({secret:result.secret,uri:result.uri,enrollmentId:result.enrollmentId});form.reset();}
   else if(operation==="enable"&&result.recoveryCodes){setPending(null);setCodes(result.recoveryCodes);}
   else location.replace("/login");
  }catch{setError("Perubahan belum dapat dikonfirmasi. Coba masuk kembali.");}finally{submitting.current=false;setBusy(false);}
 }
 const path=pending?qrMatrix(pending.uri).flatMap((row,y)=>row.flatMap((dark,x)=>dark?[`M${x+4} ${y+4}h1v1h-1z`]:[])).join(""):"";
 return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Verifikasi dua langkah</h1><p>Status: {enabled||codes?"Aktif":"Nonaktif"}</p></div>
 {codes?<><p role="status">Simpan kode pemulihan berikut di tempat aman. Kode hanya ditampilkan sekali.</p><div style={{display:"grid",gap:".5rem",overflowWrap:"anywhere"}}>{codes.map(code=><code key={code}>{code}</code>)}</div><button type="button" onClick={()=>location.replace("/login")}>Kembali ke login</button></>:<>
 {!keyConfigured?<p role="alert">Kunci enkripsi belum tersedia. Hubungi operator.</p>:<>
 {pending&&<><p>Pindai QR atau masukkan kunci manual. Berlaku 5 menit.</p><svg role="img" aria-label="QR aktivasi autentikator" viewBox="0 0 65 65" width="220" height="220" shapeRendering="crispEdges"><rect width="65" height="65" fill="white"/><path d={path} fill="black"/></svg><code style={{overflowWrap:"anywhere"}}>{pending.secret}</code></>}
 <form method="post" action="/api/admin/totp" className="stack" key={pending?"confirm":"start"} onSubmit={submit} aria-busy={busy}>
 <SecurePasswordField name="password" label="Kata sandi saat ini" autoComplete="current-password" maxLength={128}/>
 {(enabled||pending)&&<label className="label">{enabled?"Kode autentikator atau pemulihan":"Kode autentikator"}<input name="code" autoComplete="one-time-code" inputMode={enabled?"text":"numeric"} maxLength={enabled?32:6} pattern={enabled?"([0-9]{6}|[0-9a-fA-F]{32})":"[0-9]{6}"} required/></label>}
 {error&&<p role="alert" className="error">{error}</p>}<button disabled={busy}>{busy?"Memproses…":enabled?"Nonaktifkan":pending?"Aktifkan":"Siapkan autentikator"}</button>
 {pending&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setPending(null);setError("");}}>Mulai kembali</button>}
 </form></>}
 </>}</section></div>;
}
