'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import SecurePasswordField from '../../components/secure-password-field';
export default function PasswordForm({requiredChange=false,area}){
 const router=useRouter();
 const submitting=useRef(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e){
  e.preventDefault();if(submitting.current)return;
  const data=Object.fromEntries(new FormData(e.currentTarget));if(requiredChange)data.current='';
  if(data.password!==data.confirmation||data.current===data.password){setError('Kata sandi baru harus berbeda dan konfirmasi harus cocok.');return;}
  submitting.current=true;setBusy(true);setError('');
  try{const r=await fetch('/api/change-password?area='+area,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await r.json();if(!r.ok){setError(result.error||'Perubahan belum tersimpan.');return;}router.push(result.passwordChanged?'/login?password=changed':area==='admin'?'/dashboard?area=admin':'/dashboard');}
  catch{setError('Perubahan belum dapat dikonfirmasi. Coba masuk kembali.');}
  finally{submitting.current=false;setBusy(false);}
 }
 return <form method="post" action="/api/change-password" onSubmit={submit}>{!requiredChange&&<SecurePasswordField label="Kata sandi saat ini" name="current" maxLength={256} autoComplete="current-password"/>}<SecurePasswordField label="Kata sandi baru" name="password" maxLength={128} minLength={15} autoComplete="new-password"/><SecurePasswordField label="Ulangi kata sandi" name="confirmation" maxLength={128} minLength={15} autoComplete="new-password"/>{error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?'Memproses…':'Simpan kata sandi'}</button></form>;
}
