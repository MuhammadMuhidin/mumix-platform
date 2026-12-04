'use client';
import {useEffect,useState,useRef} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {qrMatrix} from '@/lib/totp-qr';
import SecurePasswordField from './secure-password-field';
type State={enabled:boolean;enrollmentId?:string;secret?:string;uri?:string;recoveryCodes?:string[]};
async function submit(body:Record<string,string>){const res=await fetch('/api/admin/totp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const data=await res.json();if(!res.ok)throw new Error(data.error??'Verifikasi gagal.');return data as State;}
export function TotpSettings(){
 const router=useRouter();
 const [state,setState]=useState<State|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);const lock=useRef(false);
 useEffect(()=>{let active=true;submit({operation:'status'}).then(data=>{if(active)setState(data);}).catch(()=>{if(active)setError('Status verifikasi tidak tersedia.');});return()=>{active=false;};},[]);
 const matrix=state?.uri?qrMatrix(state.uri):null;
 async function change(event:React.FormEvent<HTMLFormElement>){event.preventDefault();if(lock.current||!state)return;lock.current=true;setBusy(true);setError('');const form=event.currentTarget;const data=new FormData(form);try{const result=await submit({operation:state.enabled?'disable':state.enrollmentId?'enable':'begin',password:String(data.get('password')??''),code:String(data.get('code')??''),enrollmentId:state.enrollmentId??''});setState(result);form.reset();if(state.enabled){router.replace('/login');router.refresh();}}catch(e){setError(e instanceof Error?e.message:'Verifikasi gagal.');}finally{lock.current=false;setBusy(false);}}
 return <><p>Verifikasi dua langkah: <strong>{state?state.enabled?'Aktif':'Nonaktif':'Memeriksa…'}</strong></p>{state?.recoveryCodes?<div><h2>Simpan kode pemulihan</h2><p>Kode hanya ditampilkan sekali. Setiap kode hanya bisa digunakan sekali.</p><ul>{state.recoveryCodes.map(c=><li key={c}><code>{c}</code></li>)}</ul><Link href="/login">Masuk kembali</Link></div>:state&&<form method="post" action="/api/admin/totp" onSubmit={change}><fieldset disabled={busy}><SecurePasswordField name="password" label="Kata sandi saat ini" maxLength={128} autoComplete="current-password"/>{matrix&&<><svg viewBox="0 0 65 65" width="208" height="208" role="img" aria-label="QR autentikator" shapeRendering="crispEdges"><rect width="65" height="65" fill="white"/>{matrix.flatMap((row,y)=>row.map((dark,x)=>dark?<rect key={x+':'+y} x={x+4} y={y+4} width="1" height="1" fill="black"/>:null))}</svg><p>Kunci manual: <code>{state.secret}</code></p></>}{(state.enabled||state.enrollmentId)&&<label>Kode autentikator{state.enabled?' atau pemulihan':''}<input name="code" required autoComplete="one-time-code" maxLength={32}/></label>}<button type="submit">{busy?'Memproses…':state.enabled?'Nonaktifkan':state.enrollmentId?'Konfirmasi aktivasi':'Siapkan autentikator'}</button></fieldset></form>}{error&&<p role="alert">{error}</p>}</>;
}
