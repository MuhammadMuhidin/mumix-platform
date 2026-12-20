'use client';
import {useRef,useState,useSyncExternalStore} from 'react';

const subscribe=()=>()=>{};
const hydrated=()=>true;
const server=()=>false;

export default function Logout({area}){
 const interactive=useSyncExternalStore(subscribe,hydrated,server);
 const running=useRef(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(){
  if(running.current)return;
  running.current=true;setBusy(true);setError('');
  try{const r=await fetch('/api/logout?area='+area,{method:'POST'});if(!r.ok)throw Error();window.location.assign(area==='admin'?'/login?area=admin':'/login');}
  catch{setError('Keluar belum berhasil. Coba lagi.');}
  finally{running.current=false;setBusy(false);}
 }
 return <><button type="button" disabled={!interactive||busy} aria-busy={busy} data-keep-account-menu onClick={submit}>{busy?'Memproses…':'Keluar'}</button>{error&&<p role="alert">{error}</p>}</>;
}
