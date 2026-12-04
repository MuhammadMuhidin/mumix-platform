'use client';
import {useRef,useState} from 'react';
import SecurePasswordField from '../../components/secure-password-field';
import QR from '../../components/qr';
export default function TotpSettings({enabled}){
 const submitting=useRef(false),[pending,setPending]=useState(null),[codes,setCodes]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e){
  e.preventDefault();if(submitting.current)return;submitting.current=true;setBusy(true);setError('');
  const form=e.currentTarget,action=enabled?'disable':pending?'enable':'begin';
  try{
   const res=await fetch('/api/admin/totp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(form)),action,...(pending?{enrollmentId:pending.enrollmentId}:{})})});
   const result=await res.json();if(!res.ok){setError(result.error||'Perubahan tidak berhasil');return;}
   if(action==='begin'){setPending({secret:result.secret,uri:result.uri,enrollmentId:result.enrollmentId});form.reset();}
   else if(action==='enable'){setPending(null);setCodes(result.recoveryCodes);}
   else location.replace('/login');
  }catch{setError('Perubahan belum dapat dikonfirmasi. Coba masuk kembali.');}finally{submitting.current=false;setBusy(false);}
 }
 return <section className="mumix-auth-card" style={{maxWidth:'32rem',margin:'1rem auto'}}>
  <h1>Verifikasi dua langkah</h1>
  {codes?<><p role="status">Verifikasi dua langkah aktif. Simpan kode pemulihan berikut di tempat aman. Kode hanya ditampilkan sekali.</p><div style={{display:'grid',gap:'.5rem',overflowWrap:'anywhere'}}>{codes.map(code=><code key={code}>{code}</code>)}</div><button type="button" onClick={()=>location.replace("/login")}>Kembali ke login</button></>:<>
   <p>Status: <strong>{enabled||codes?'Aktif':'Nonaktif'}</strong></p>
   <p>{enabled?'Konfirmasi kata sandi dan kode untuk menonaktifkan.':'Gunakan aplikasi autentikator untuk melindungi akun admin.'}</p>
   {pending&&<div><p>Pindai QR menggunakan aplikasi autentikator, atau masukkan kunci manual. Berlaku 5 menit.</p><QR value={pending.uri} label="QR aktivasi autentikator"/><code style={{overflowWrap:'anywhere'}}>{pending.secret}</code><p><a href={pending.uri}>Buka di aplikasi autentikator</a></p></div>}
   <form method="post" action="/api/admin/totp" key={pending?'confirm':'start'} onSubmit={submit} aria-busy={busy}>
    <SecurePasswordField label="Kata sandi saat ini" name="password" autoComplete="current-password" maxLength={256}/>
    {(enabled||pending)&&<label>{enabled?'Kode autentikator atau pemulihan':'Kode autentikator'}<input name="code" autoComplete="one-time-code" inputMode={enabled?'text':'numeric'} pattern={enabled?'([0-9]{6}|[0-9a-fA-F]{32})':'[0-9]{6}'} maxLength={enabled?32:6} required/></label>}
    {error&&<p role="alert" className="error">{error}</p>}
    <button disabled={busy}>{busy?'Memproses…':enabled?'Nonaktifkan':pending?'Aktifkan':'Siapkan autentikator'}</button>
    {pending&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setPending(null);setError('');}}>Mulai kembali</button>}
   </form>
  </>}
 </section>;
}
