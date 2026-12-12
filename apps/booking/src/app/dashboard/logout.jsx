'use client';
import {useRef,useState} from 'react';
export default function Logout({area}){
 const submitting=useRef(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(){if(submitting.current)return;submitting.current=true;setBusy(true);setError('');try{const r=await fetch('/api/logout?area='+area,{method:'POST'});if(!r.ok)throw Error();window.location.replace('/login?area='+area);}catch{setError('Belum berhasil keluar. Coba kembali.');}finally{submitting.current=false;setBusy(false);}}
 return <><button disabled={busy} onClick={submit}>Keluar</button>{error&&<p role="alert">{error}</p>}</>;
}
