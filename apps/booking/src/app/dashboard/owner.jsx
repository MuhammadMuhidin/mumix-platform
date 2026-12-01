'use client';
import PageSkeleton from '../components/page-skeleton';
import {useEffect,useState} from 'react';
import Assets from './assets';
import Sessions from './sessions';
import ProfileForm from './profile-form';
const policyExample={pricing:'session',perParticipant:false,rates:[],depositKind:'percent',depositValue:50,settleBefore:'complete',refundRules:[],reschedule:{enabled:false,cutoffMinutes:0,maxChanges:0,confirmation:'manual'},fields:[],description:''};
export default function Owner({panel}){
 const [data,setData]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function refresh(){const r=await fetch('/api/catalog',{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);setData(j);}
 useEffect(()=>{fetch('/api/catalog',{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error);setData(j);}).catch(e=>setMessage(e.message));},[]);
 async function send(command){setBusy(true);setMessage('');try{const r=await fetch('/api/catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command)});const j=await r.json();if(!r.ok)throw Error(j.error);await refresh();setMessage('Tersimpan');}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 function submit(e,action,make){e.preventDefault();try{const fields=Object.fromEntries(new FormData(e.currentTarget));send({action,...make(fields)});}catch{setMessage('Format data tidak valid');}}
 if(!data)return message?<p role="alert">{message}</p>:<PageSkeleton variant={panel==='usaha'?'form':'list'} compact/>;
 const t=data.tenant;
 return <>{message&&<p role={message==='Tersimpan'?'status':'alert'} className={message==='Tersimpan'?'booking-profile-success':'booking-profile-error'}>{message}</p>}
 {panel==='usaha'&&<ProfileForm key={JSON.stringify([t.config,t.slug,t.name,t.timezone])} tenant={t} busy={busy} onSave={send}/>}
{panel==='sumber-daya'&&<><section><h2>Sumber daya</h2>{data.resources.map(r=><p key={r.id}>{r.name} · {r.kind} · {r.capacity} · ID: <code>{r.id}</code> <button disabled={busy} onClick={()=>send({action:'master_state',data:{kind:'resource',id:r.id,operation:r.active?'deactivate':'activate'}})}>{r.active?'Nonaktifkan':'Aktifkan'}</button></p>)}</section>
 <form onSubmit={e=>submit(e,'resource',f=>({data:{name:f.name,kind:f.kind,capacity:Number(f.capacity)}}))}><h3>Tambah sumber daya</h3><label>Nama<input name="name" required/></label><label>Jenis<select name="kind"><option value="exclusive">Eksklusif</option><option value="shared">Bersama</option></select></label><label>Kapasitas<input name="capacity" type="number" min="1" defaultValue="1" required/></label><button disabled={busy}>Simpan</button></form>
 </>}
{panel==='layanan'&&<><section><h2>Layanan</h2>{data.services.map(s=><p key={s.id}>{s.name} · Rp{Number(s.price).toLocaleString('id-ID')} · ID: <code>{s.id}</code> <button disabled={busy} onClick={()=>send({action:'master_state',data:{kind:'service',id:s.id,operation:s.active?'deactivate':'activate'}})}>{s.active?'Nonaktifkan':'Aktifkan'}</button></p>)}</section>
 <form onSubmit={e=>submit(e,'service',f=>({data:JSON.parse(f.config)}))}><h3>Tambah / ubah layanan</h3><p>Isi kelompok sumber daya menggunakan ID di atas. Tambahkan id layanan untuk memperbarui konfigurasi. Harga adalah rupiah final.</p><textarea name="config" rows={22} defaultValue={JSON.stringify({name:'',confirmation:'manual',paymentMode:'onsite',durationMin:30,durationMax:30,durationStep:30,bufferBefore:0,bufferAfter:0,minParticipants:1,maxParticipants:1,price:0,config:policyExample,groups:[{key:'utama',selection:'either',resources:[]}]},null,2)} required/><button disabled={busy}>Simpan layanan</button></form>
 </>}
{panel==='pembayaran'&&<><section><h2>Metode pembayaran</h2>{data.methods.map(m=><p key={m.id}>{m.label} <button disabled={busy} onClick={()=>send({action:'master_state',data:{kind:'method',id:m.id,operation:m.active?'deactivate':'activate'}})}>{m.active?'Nonaktifkan':'Aktifkan'}</button></p>)}</section>
 <form onSubmit={e=>submit(e,'payment_method',f=>({data:{kind:'bank',label:f.label,details:{bank:f.bank,accountName:f.accountName,accountNumber:f.accountNumber}}}))}><h3>Tambah rekening</h3>{[['label','Label'],['bank','Bank'],['accountName','Pemilik rekening'],['accountNumber','Nomor rekening']].map(([n,l])=><label key={n}>{l}<input name={n} required/></label>)}<button disabled={busy}>Simpan</button></form>
 </>}
{panel==='staf'&&<><section><h2>Staf</h2>{data.staff.map(s=><p key={s.id}>{s.username} <button disabled={busy} onClick={()=>send({action:'staff_state',data:{id:s.id,active:!s.active}})}>{s.active?'Nonaktifkan':'Aktifkan'}</button></p>)}</section>
 <form onSubmit={e=>submit(e,'staff_create',f=>f)}><h3>Tambah staf</h3><label>Nama pengguna<input name="username" required/></label><label>Kata sandi<input type="password" name="password" minLength={12} required autoComplete="new-password"/></label><button disabled={busy}>Buat staf</button></form>
 </>}
{panel==='jadwal'&&<><form onSubmit={e=>submit(e,'block',f=>({data:{resourceId:f.resourceId||null,start:new Date(f.start).toISOString(),end:new Date(f.end).toISOString(),reason:f.reason}}))}><h2>Blok jadwal</h2><label>Sumber daya<select name="resourceId"><option value="">Seluruh usaha</option>{data.resources.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>Mulai (zona waktu perangkat)<input type="datetime-local" name="start" required/></label><label>Selesai<input type="datetime-local" name="end" required/></label><label>Alasan<input name="reason" required/></label><button disabled={busy}>Blokir</button>{data.blocks.map(b=><p key={b.id}>{new Date(b.starts_at).toLocaleString('id-ID')} · {b.reason} <button type="button" disabled={busy} onClick={()=>send({action:'unblock',id:b.id})}>Buka blokir</button></p>)}</form>
 <Sessions data={data} onSaved={refresh}/></>}
{panel==='media'&&<><Assets data={data} onSaved={refresh}/></>}
{panel==='publikasi'&&<><section><h2>Publikasi</h2><p>Status: {t.publication}</p>{t.slug&&<p><a href={'/'+t.slug}>Halaman reservasi</a> · <a href="/preview">Pratinjau</a></p>}<button disabled={busy} onClick={()=>send({action:'publication',state:t.publication==='live'?'paused':'live'})}>{t.publication==='live'?'Jeda reservasi publik':'Publikasikan / buka kembali'}</button></section></>}</>;
}
