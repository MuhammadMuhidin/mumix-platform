'use client';
import {useRef,useState} from 'react';
export default function Logout({area}){
 const running=useRef(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(){
  if(running.current)return;
  running.current=true;setBusy(true);setError('');
  try{const r=await fetch('/api/logout?area='+area,{method:'POST'});if(!r.ok)throw Error();window.location.assign(area==='admin'?'/login?area=admin':'/login');}
  catch{setError('Keluar belum berhasil. Coba lagi.');}
  finally{running.current=false;setBusy(false);}
 }
 return <><button type="button" disabled={busy} aria-busy={busy} onClick={submit}>{busy?'Memproses…':'Keluar'}</button>{error&&<p role="alert">{error}</p>}</>;
}
