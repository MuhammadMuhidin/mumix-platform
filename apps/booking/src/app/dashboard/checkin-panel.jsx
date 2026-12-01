'use client';
import {useRef,useState} from 'react';
import Scanner from './scanner';
import {Tabs} from './work-ui';
export default function CheckinPanel({busy,message,onScan}){
 const [mode,setMode]=useState('camera'),[code,setCode]=useState('');
 const locked=useRef(false);
 async function validate(value){
  if(busy||locked.current)return;
  locked.current=true;
  try{await onScan(value.trim());}finally{locked.current=false;}
 }
 return <div className="booking-checkin-panel">
  <p className="booking-checkin-intro">Pindai QR reservasi atau masukkan kode check-in pengunjung.</p>
  <Tabs items={[[ 'camera','Kamera'],['manual','Kode / USB']]} value={mode} onChange={value=>{if(!busy)setMode(value);}}/>
  {message&&<p className="booking-checkin-error" role="alert">{message}</p>}
  {mode==='camera'?<Scanner disabled={busy} onScan={validate}/>:<form className="booking-checkin-manual" onSubmit={e=>{e.preventDefault();validate(code);}}>
   <label>Kode QR / scanner USB<input name="code" value={code} onChange={e=>setCode(e.target.value)} required minLength={43} maxLength={43} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus disabled={busy} placeholder="Masukkan kode check-in"/></label>
   <button type="submit" disabled={busy||code.trim().length!==43}>{busy?'Memvalidasi…':'Validasi kode'}</button>
  </form>}
  {busy&&mode==='camera'&&<p role="status">Memvalidasi kode…</p>}
 </div>;
}
