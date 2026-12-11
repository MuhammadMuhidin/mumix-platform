'use client';
import "../components/password-recovery.css";
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import SecurePasswordField from '../components/secure-password-field';
export default function LoginForm({area}){
 const router=useRouter();
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e){
  e.preventDefault();setBusy(true);setError('');
  try{
   const fd=new FormData(e.currentTarget);
   const res=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(fd),area})});
   const data=await res.json();
   if(!res.ok){setError(data.error);return;}
   router.push(area==='admin'?'/dashboard?area=admin':'/dashboard');
  }catch{setError('Koneksi gagal');}
  finally{setBusy(false);}
 }
 return <form onSubmit={submit} aria-busy={busy}><label>Email atau nama pengguna<input autoComplete="username" name="username" required maxLength={150}/></label><SecurePasswordField label="Kata sandi" name="password" autoComplete="current-password" maxLength={256}/>{area==="customer"&&<Link href="/login/lupa-kata-sandi" className="mumix-auth-forgot">Lupa kata sandi?</Link>}{error&&<p role="alert" className="error">{error}</p>}<button disabled={busy}>{busy?'Memproses…':'Masuk'}</button></form>;
}
