'use client';
import {useRef,useState} from 'react';
export default function PasswordForm({requiredChange=false}){
 const submitting=useRef(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e){
  e.preventDefault();if(submitting.current)return;
  const data=Object.fromEntries(new FormData(e.currentTarget));if(requiredChange)data.current='';
  if(data.password!==data.confirmation||data.current===data.password){setError('Kata sandi baru harus berbeda dan konfirmasi harus cocok.');return;}
  submitting.current=true;setBusy(true);setError('');
  try{const r=await fetch('/api/change-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await r.json();if(!r.ok){setError(result.error||'Perubahan belum tersimpan.');return;}location.assign('/dashboard');}
  catch{setError('Perubahan belum dapat dikonfirmasi. Coba masuk kembali.');}
  finally{submitting.current=false;setBusy(false);}
 }
 return <form method="post" action="/api/change-password" onSubmit={submit}>{!requiredChange&&<label>Kata sandi saat ini<input type="password" name="current" required maxLength={256} autoComplete="current-password"/></label>}<label>Kata sandi baru<input type="password" name="password" required minLength={15} maxLength={128} autoComplete="new-password"/></label><label>Ulangi kata sandi<input type="password" name="confirmation" required minLength={15} maxLength={128} autoComplete="new-password"/></label>{error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?'Memproses…':'Simpan kata sandi'}</button></form>;
}
