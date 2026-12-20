'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import PaginationControls from '../components/pagination-controls';
import SecurePasswordField from '../components/secure-password-field';
import PasswordChangeCard from '../components/password-change-card';
export async function request(path,body){
 const response=await fetch(path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
 const result=await response.json();
 if(!response.ok)throw new Error(result.error??'Permintaan gagal.');
 return result;
}
const toInput=(v,type)=>type==='number'?Number(v):type==='nullableNumber'?v===''?null:Number(v):type==='nullableDate'?v||null:type==='bool'?v==='true':type==='datetime'?new Date(v).toISOString():type==='nullableDatetime'?v?new Date(v).toISOString():null:v;
export function Reference({name,label,kind,defaultValue='',defaultLabel='',multiple=false,onChange}){
 const [q,setQ]=useState(''),[page,setPage]=useState(1),[result,setResult]=useState(null),[error,setError]=useState(''),[selected,setSelected]=useState(defaultValue?[{id:defaultValue,label:defaultLabel||defaultValue}]:[]);
 const [open,setOpen]=useState(false);
 useEffect(()=>{if(!open)return;const controller=new AbortController();fetch('/api/operator/lookup?'+new URLSearchParams({kind,q,page:String(page)}),{signal:controller.signal,cache:'no-store'}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error);setResult(data);setError('');}).catch(e=>{if(e.name!=='AbortError')setError(e.message||'Tidak dapat memuat pilihan.');});return()=>controller.abort();},[open,kind,q,page]);
 function select(row){const next=multiple?(selected.some(x=>x.id===row.id)?selected.filter(x=>x.id!==row.id):[...selected,row]):[row];setSelected(next);onChange?.(next);if(!multiple)setOpen(false);}
 return <div className="work-grid"><label>{label}</label><input type="hidden" name={name} value={multiple?JSON.stringify(selected.map(x=>x.id)):selected[0]?.id??''}/><button className="secondary" type="button" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{selected.length?selected.map(x=>x.label).join(', '):'Pilih '+label.toLowerCase()}</button>{open&&<div className="workspace-panel"><label>Cari {label.toLowerCase()}<input value={q} onChange={e=>{setQ(e.target.value);setPage(1);setResult(null);}} placeholder="Nama atau nomor"/></label>{error&&<p role="alert">{error}</p>}{result?result.rows.length?result.rows.map(row=><button type="button" className="secondary" key={row.id} aria-pressed={selected.some(x=>x.id===row.id)} onClick={()=>select(row)}>{row.label}{selected.some(x=>x.id===row.id)?' ✓':''}</button>):<p>Data tidak tersedia.</p>:<p role="status">Memuat…</p>}<PaginationControls page={page} onPrevious={page>1?()=>setPage(v=>v-1):undefined} onNext={result?.hasNext?()=>setPage(v=>v+1):undefined}/>{multiple&&<button type="button" onClick={()=>setOpen(false)}>Gunakan pilihan</button>}</div>}</div>;
}
export function ActionForm({title=undefined,action,fields=[],values={},area='customer',keyed=/** @type {boolean|string} */ (true),transform=undefined,children=null,disabled=false,button='Simpan',onSuccess=undefined}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[link,setLink]=useState('');
 const key=useRef(''),fingerprint=useRef(''),pending=useRef(false);
 const router=useRouter();
 async function submit(e){e.preventDefault();if(pending.current)return;pending.current=true;setBusy(true);setError('');setMessage('');setLink('');
  try{
   const formElement=e.currentTarget;
   const form=new FormData(formElement),input={...values};
   for(const field of fields){const v=String(form.get(field.name)??'');if(field.type==='multiReference'){input[field.name]=JSON.parse(v||'[]');if(!input[field.name].length)throw Error('Pilih '+field.label.toLowerCase()+'.');}else if(field.type==='reference'){if(!v)throw Error('Pilih '+field.label.toLowerCase()+'.');input[field.name]=v;}else input[field.name]=toInput(v,field.type);}
   const data=transform?await transform(input,form):input;
   const fp=JSON.stringify(data);if(!key.current||fingerprint.current!==fp){key.current=crypto.randomUUID();fingerprint.current=fp;}
   if(keyed)data[typeof keyed==='string'?keyed:'key']=key.current;
   const result=await request(area==='admin'?'/api/admin':'/api/operator',{action,input:data});
   key.current='';fingerprint.current='';setMessage(result?.queued===false?'Permintaan baru belum tersedia; coba kembali nanti.':'Berhasil disimpan.');
   if(result?.token)setLink(location.origin+'/status#'+result.token);
   if(area==='admin'&&action==='savePlan'&&!('id' in values && values.id))formElement.reset();
   onSuccess?.(result);router.refresh();
  }catch(err){setError(err.message||'Permintaan gagal.');}finally{pending.current=false;setBusy(false);}
 }
 return <form onSubmit={submit} className="work-form" aria-busy={busy}>{title&&<h3 className="full">{title}</h3>}{fields.map(f=>{const v=f.default??'';if(f.type==='reference'||f.type==='multiReference')return <Reference key={f.name} name={f.name} label={f.label} kind={f.kind} defaultValue={String(v)} defaultLabel={f.defaultLabel} multiple={f.type==='multiReference'} onChange={f.onChange}/>;if(f.type==='select'||f.type==='bool')return <label key={f.name}>{f.label}<select name={f.name} defaultValue={String(v)} required>{(f.type==='bool'?[['true','Ya'],['false','Tidak']]:f.options).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>;if(f.type==='textarea')return <label key={f.name} className="full">{f.label}<textarea name={f.name} defaultValue={String(v)} maxLength={f.max??500} required={!f.optional}/></label>;return <label key={f.name}>{f.label}<input name={f.name} defaultValue={String(v)} type={['number','nullableNumber'].includes(f.type)?'number':['date','nullableDate'].includes(f.type)?'date':['datetime','nullableDatetime'].includes(f.type)?'datetime-local':f.type==='email'?'email':f.type==='time'?'time':'text'} step={f.step??(f.type==='number'||f.type==='nullableNumber'?1:undefined)} min={f.min} max={f.maxValue} maxLength={f.max??150} required={!f.optional&&!['nullableNumber','nullableDate','nullableDatetime'].includes(f.type)}/></label>;})}{children}<button type="submit" disabled={busy||disabled}>{busy?'Memproses…':button}</button>{error&&<p className="full" role="alert">{error}</p>}{message&&<p className="full" role="status">{message}</p>}{link&&<div className="full work-grid"><label>Tautan privat<input readOnly value={link}/></label><button type="button" className="secondary" onClick={()=>navigator.clipboard.writeText(link).catch(()=>setError('Salin tautan secara manual.'))}>Salin tautan</button></div>}</form>;
}
export function PasswordForm({area,requiredChange=false,relogin=false}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e){e.preventDefault();setBusy(true);setError('');try{const f=new FormData(e.currentTarget);const r=await request('/api/change-password?area='+area,{current:String(f.get('current')??''),password:f.get('password'),confirmation:f.get('confirmation')});window.location.assign(r.passwordChanged?'/login?password=changed':'/dashboard'+(area==='admin'?'?area=admin':''));}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <PasswordChangeCard requiredChange={requiredChange} relogin={relogin}><form onSubmit={submit}>{!requiredChange&&<SecurePasswordField label="Kata sandi saat ini" name="current" autoComplete="current-password"/>}<SecurePasswordField label="Kata sandi baru" name="password" minLength={15}/><SecurePasswordField label="Ulangi kata sandi" name="confirmation" minLength={15}/>{error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?'Memproses…':'Perbarui kata sandi'}</button></form></PasswordChangeCard>;
}
export function Logout({area}){const router=useRouter();const [error,setError]=useState('');return <><button type="button" onClick={async()=>{try{await request('/api/logout?area='+area,{});router.replace('/login');router.refresh();}catch(e){setError(e.message);}}}>Keluar</button>{error&&<p role="alert">{error}</p>}</>;}
export const money=v=>'Rp '+BigInt(v??0).toLocaleString('id-ID');
export const dateTime=(v,tz)=>v?new Date(v).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:tz||'Asia/Jakarta'}):'—';
export function Table({columns,rows,actions=undefined}){return rows.length?<div className="work-table-wrap"><table className="work-table"><thead><tr>{columns.map(c=><th key={c.label}>{c.label}</th>)}{actions&&<th>Tindakan</th>}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.id??r.account_id??i}>{columns.map(c=><td data-label={c.label} key={c.label}>{c.render?c.render(r):String(r[c.key]??'—')}</td>)}{actions&&<td data-label="Tindakan">{actions(r)}</td>}</tr>)}</tbody></table></div>:<p className="muted">Belum ada data.</p>;}
export function Edit({title='Ubah',children}){return <details className="mumix-context-action"><summary>{title}</summary>{children}</details>;}
