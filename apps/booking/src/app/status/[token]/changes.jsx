'use client';
import {friendlyError} from '../../../domain/visible-polling.mjs';
import {useRef,useState} from 'react';
import ChangeForm from '../../components/change-form';
import {Confirmation} from '../../dashboard/work-ui';
import {changeLabels} from '../../../domain/private-status.mjs';
export default function Changes({token,data,onSaved}){
 const [options,setOptions]=useState(null),[message,setMessage]=useState(''),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false);const lock=useRef(false);const [pending,setPending]=useState(null);
 const path='/api/status/'+token+'/change';
 async function send(action,body){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,data:body})}),j=await r.json();if(!r.ok)throw Error(j.error);return j;}
 function cancel(e){e.preventDefault();if(lock.current||pending!==null)return;setMessage('');setFailed(false);setPending(new FormData(e.currentTarget).get('reason'));}
 async function confirmCancel(){if(lock.current||pending===null)return;lock.current=true;setBusy(true);setFailed(false);setMessage('');try{const r=await send('cancel',{reason:pending});setPending(null);setMessage(r.status==='pending'?'Permintaan menunggu persetujuan pengelola.':'Reservasi dibatalkan.');onSaved?.();}catch(e){setFailed(true);setMessage(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setFailed(false);setMessage('');try{const r=await fetch(path,{cache:'no-store'}),j=await r.json();if(!r.ok)throw Error(j.error);setOptions(j);}catch(e){setFailed(true);setMessage(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 const canCancel=['held','proof_pending','approval_pending','correction','confirmed'].includes(data.status),canChange=data.status==='confirmed'&&data.reschedule.enabled;
 const hasHistory=data.cancellations?.length||data.changes?.length;
 if(!canCancel&&!canChange&&!hasHistory&&!message)return null;
 return <section className="booking-private-card booking-private-changes"><h2>Kelola reservasi</h2>{data.cancellations?.map(c=><div className="booking-private-note" key={c.id}><strong>Pembatalan · {changeLabels[c.state]??'Status belum diketahui'}</strong><p>{c.reason}</p></div>)}{data.changes?.map(c=><div className="booking-private-note" key={c.id}><strong>Perubahan jadwal · {changeLabels[c.state]??'Status belum diketahui'}</strong><p>{new Date(c.starts_at).toLocaleString('id-ID',{timeZone:data.timezone})}</p></div>)}
 {canChange&&<details><summary>Ubah jadwal</summary><p>Perubahan mengikuti ketentuan layanan dan ketersediaan jadwal.</p><button type="button" className="booking-private-secondary" disabled={busy} onClick={load}>{busy?'Memuat…':'Pilih jadwal baru'}</button>{options&&<ChangeForm data={options} endpoint={path} onBack={()=>setOptions(null)} send={async d=>{const r=await send('reschedule',d);onSaved?.();return r;}}/>}</details>}
 {canCancel&&<details><summary>Ajukan pembatalan</summary><p>Pengajuan pembatalan mengikuti ketentuan reservasi dan pengembalian dana.</p><form className="booking-private-form booking-confirm-content" hidden={pending!==null} onSubmit={cancel}><label>Alasan pembatalan<textarea name="reason" maxLength={500} required rows={3} disabled={busy} placeholder="Tuliskan alasan pembatalan"/></label><button className="booking-private-secondary booking-private-danger" disabled={busy}>{busy?'Memproses…':'Ajukan pembatalan'}</button></form>{pending!==null&&<Confirmation intent={{title:'Ajukan pembatalan?',label:'Ajukan pembatalan',danger:true,icon:'calendar',description:'Reservasi dapat langsung dibatalkan atau menunggu persetujuan pengelola sesuai pembayaran dan ketentuan reservasi.',rows:[['Alasan',pending]],note:'Pengembalian dana, jika ada, mengikuti kebijakan reservasi.'}} busy={busy} error={failed?message:''} onCancel={()=>{setPending(null);setMessage('');}} onConfirm={confirmCancel}/>}</details>}
 {message&&pending===null&&<p role={failed?'alert':'status'} className={failed?'booking-private-error':'booking-private-note'}>{message}</p>}</section>;
}
