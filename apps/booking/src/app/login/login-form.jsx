'use client';
import {useRef,useState} from 'react';
import SecurePasswordField from '../components/secure-password-field';
export default function LoginForm({initialChallenge=false}){
 const submitting=useRef(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[challenge,setChallenge]=useState(initialChallenge),[recovery,setRecovery]=useState(false);
 async function submit(e){
  e.preventDefault();if(submitting.current)return;submitting.current=true;setBusy(true);setError('');
  try{
   const payload=Object.fromEntries(new FormData(e.currentTarget));
   const res=await fetch(challenge?'/api/login/totp':'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const data=await res.json();if(!res.ok){setError(data.error||'Verifikasi gagal');return;}
   if(data.totpRequired){location.replace('/login');return;}
   location.replace('/login');
  }catch{setError('Koneksi gagal');}finally{submitting.current=false;setBusy(false);}
 }
 async function cancel(){
  if(submitting.current)return;submitting.current=true;setBusy(true);setError('');
  try{const res=await fetch('/api/logout',{method:'POST'});if(!res.ok)throw Error();setChallenge(false);setRecovery(false);}
  catch{setError('Tidak dapat membatalkan verifikasi. Coba lagi.');}finally{submitting.current=false;setBusy(false);}
 }
 return <form method="post" action={challenge?"/api/login/totp":"/api/login"} key={challenge?'totp':'password'} onSubmit={submit} aria-busy={busy}>
  {challenge?<><h2>Verifikasi dua langkah</h2><p>Masukkan {recovery?'kode pemulihan':'6 digit kode dari aplikasi autentikator'}.</p><label>{recovery?'Kode pemulihan':'Kode autentikator'}<input key={String(recovery)} name="code" autoComplete="one-time-code" inputMode={recovery?'text':'numeric'} pattern={recovery?'[0-9a-fA-F]{32}':'[0-9]{6}'} maxLength={recovery?32:6} required/></label><button type="button" className="secondary" disabled={busy} onClick={()=>{setRecovery(!recovery);setError('');}}>{recovery?'Gunakan autentikator':'Gunakan kode pemulihan'}</button></>:<><label>Nama pengguna<input autoComplete="username" name="username" required maxLength={150}/></label><SecurePasswordField label="Kata sandi" name="password" autoComplete="current-password" maxLength={256}/></>}
  {error&&<p role="alert" className="error">{error}</p>}
  <button disabled={busy}>{busy?'Memproses…':challenge?'Verifikasi':'Masuk'}</button>
  {challenge&&<button type="button" className="secondary" disabled={busy} onClick={cancel}>Kembali ke login</button>}
 </form>;
}
