'use client';
import "../components/password-recovery.css";
import {useRef,useState} from 'react';
import Link from 'next/link';
import SecurePasswordField from '../components/secure-password-field';
export default function LoginForm(){
 const submitting=useRef(false);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e){
  e.preventDefault();if(submitting.current)return;submitting.current=true;setBusy(true);setError('');
  try{
   const fd=new FormData(e.currentTarget);
   const res=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(fd))});
   const data=await res.json();
   if(!res.ok){setError(data.error);return;}
   window.location.replace(data.role==='admin'?'/dashboard?area=admin':'/dashboard');
  }catch{setError('Koneksi gagal');}
  finally{submitting.current=false;setBusy(false);}
 }
 return <form onSubmit={submit} aria-busy={busy}><label>Email atau nama pengguna<input autoComplete="username" name="username" required maxLength={150}/></label><SecurePasswordField label="Kata sandi" name="password" autoComplete="current-password" maxLength={256}/><Link href="/login/lupa-kata-sandi" className="mumix-auth-forgot">Lupa kata sandi?</Link>{error&&<p role="alert" className="error">{error}</p>}<button disabled={busy}>{busy?'Memproses…':'Masuk'}</button></form>;
}
