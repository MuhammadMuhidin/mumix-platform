"use client";
import {useActionState,useId,useRef,useState,useSyncExternalStore,type ReactNode,type FormEvent} from "react";
import Link from "next/link";
import SubmitButton from "@/app/components/submit-button";
import IssuedCredential from "@/app/components/issued-credential";
import {useRouter} from "next/navigation";
import {activateWithResult,manageCustomerWithResult} from "./actions";
export type Choice={id:string;name:string;price:string;duration:number};
const rupiah=(n:string)=>"Rp"+BigInt(n).toLocaleString("id-ID");
export function AdminModal({title,label,children,primary=false,resetOnClose=false}:{title:string;label:string;children:ReactNode;primary?:boolean;resetOnClose?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId(),[open,setOpen]=useState(false);
 const saving=()=>!!dialog.current?.querySelector(".order-admin-account-flow[aria-busy=true]");
 function close(){if(!saving())dialog.current?.close();}
 return <><button ref={trigger} type="button" className={primary?"":"secondary"} onClick={()=>{setOpen(true);dialog.current?.showModal();}}>{label}</button><dialog ref={dialog} className="order-admin-dialog" aria-labelledby={id} onClose={()=>{setOpen(false);trigger.current?.focus();}} onCancel={e=>{if(saving())e.preventDefault();}} onClick={e=>{if(e.target===e.currentTarget)close();}}><div className="order-admin-dialog-inner"><div className="order-admin-dialog-heading"><h2 id={id}>{title}</h2><button type="button" className="secondary" onClick={close}>Tutup</button></div><div className="order-admin-dialog-body">{(!resetOnClose||open)&&children}</div></div></dialog></>;
}
export function Toast({message,error=false}:{message:string;error?:boolean}){
 const [visible,setVisible]=useState(true);
 return visible?<div className={"order-admin-toast "+(error?"error":"success-message")}><p role={error?"alert":"status"}>{message}</p><button type="button" className="secondary" onClick={()=>setVisible(false)} aria-label="Tutup notifikasi">Tutup</button></div>:null;
}
export function RenewalFields({plans,end,now}:{plans:Choice[];end:string;now:number}){
 const [selected,setSelected]=useState(plans[0]?.id??"");
 const plan=plans.find(p=>p.id===selected);
 const expiry=plan?new Date(Math.max(now,new Date(end).getTime())+plan.duration*86400000):null;
 return <><label className="label">Paket perpanjangan<select name="planId" value={selected} onChange={e=>setSelected(e.target.value)}>{plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{plan&&expiry?<div className="order-admin-preview"><strong>{rupiah(plan.price)}</strong><p>Estimasi masa berlaku baru: {expiry.toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})} WIB</p></div>:null}<label><input type="checkbox" name="paid" required/> Pembayaran diterima</label><SubmitButton>Perpanjang</SubmitButton></>;
}
export function AccountFields({enabled,tenantId}:{enabled:boolean;tenantId:string}){
 const router=useRouter(),root=useRef<HTMLDivElement>(null),inFlight=useRef(false);
 const [active,setActive]=useState(enabled),[reset,setReset]=useState(false),[pending,setPending]=useState(false);
 const [result,setResult]=useState<Awaited<ReturnType<typeof manageCustomerWithResult>>|null>(null);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  // Acquire the lock synchronously, before any React render or server request.
  if(inFlight.current||result?.ok)return;
  const data=new FormData(e.currentTarget);
  inFlight.current=true;setPending(true);setResult(null);
  try{
   // A single imperative server-action call; do not mix a form action/reset
   // with a conditional credential panel in a server-rendered dialog.
   const next=await manageCustomerWithResult({ok:false,message:""},data);
   setResult(next);
  }catch{
   setResult({ok:false,message:"Perubahan akun belum dapat dikonfirmasi. Periksa akun sebelum mencoba kembali."});
  }finally{inFlight.current=false;setPending(false);}
 }
 function finish(){
  setResult(null);setReset(false);
  root.current?.closest("dialog")?.close();
  router.refresh();
 }
 return <div ref={root} className="order-admin-account-flow" aria-busy={pending}>
  {result?.ok ? <div key="result" className="order-admin-account-result">
   <p className="success-message" role="status">{result.message}</p>
   {result.credential?<IssuedCredential credential={result.credential} onDismiss={finish}/>:<button type="button" className="secondary" onClick={finish}>Tutup</button>}
  </div>:<form key="edit" className="stack order-admin-account-form" onSubmit={submit} aria-busy={pending}>
   <input type="hidden" name="tenantId" value={tenantId}/>
   <fieldset className="order-admin-account-fields" disabled={pending}>
    <label><input type="checkbox" name="enabled" checked={active} onChange={e=>setActive(e.target.checked)}/> Outlet aktif</label>
    <label><input type="checkbox" name="reset" checked={reset} onChange={e=>setReset(e.target.checked)}/> Reset kata sandi sementara (24 jam)</label>
    {active!==enabled||reset?<label><input type="checkbox" required/> Saya mengonfirmasi perubahan akses akun.</label>:null}
    <button type="submit" disabled={pending}>{pending?"Menyimpan…":"Simpan akun"}</button>
   </fieldset>
   {result&&!result.ok&&<p className="error" role="alert">{result.message}</p>}
  </form>}
 </div>;
}

export function PlanFields({plan}:{plan?:{name:string;description:string;duration:number;price:string;regular:string;featured:boolean;active:boolean}}){
 const [price,setPrice]=useState(plan?.price??""),[regular,setRegular]=useState(plan?.regular??"");
 const invalid=regular!==""&&price!==""&&Number(regular)<=Number(price);
 return <><label className="label">Nama<input name="name" defaultValue={plan?.name} required maxLength={100}/></label><label className="label">Deskripsi<textarea name="description" defaultValue={plan?.description} maxLength={2000}/></label><label className="label">Durasi (hari)<input name="durationDays" defaultValue={plan?.duration} type="number" min={1} max={3660} required/></label><label className="label">Harga jual (rupiah)<input name="price" type="number" min={0} max={1000000000000} step={1} value={price} onChange={e=>setPrice(e.target.value)} required/></label><label className="label">Harga normal (opsional)<input name="regularPrice" type="number" min={1} max={1000000000000} step={1} value={regular} onChange={e=>setRegular(e.target.value)} aria-invalid={invalid}/></label>{invalid?<p className="error" role="alert">Harga normal harus lebih besar dari harga jual.</p>:<small className="muted">Kosongkan jika tidak ada harga pembanding.</small>}<label><input name="featured" type="checkbox" defaultChecked={plan?.featured}/> Paket unggulan</label><small className="muted">Memilih unggulan baru menggantikan unggulan aktif sebelumnya.</small>{plan?<label><input name="active" type="checkbox" defaultChecked={plan.active}/> Aktif</label>:null}<SubmitButton disabled={invalid}>{plan?"Simpan":"Simpan paket"}</SubmitButton></>;
}
const subscribeHydration=()=>()=>{};
const clientHydrated=()=>true;
const serverHydrated=()=>false;
export function Activation({plans}:{plans:Choice[]}){
 const [state,action,pending]=useActionState(activateWithResult,{ok:false,message:""});
 const ready=useSyncExternalStore(subscribeHydration,clientHydrated,serverHydrated);
 const [name,setName]=useState(""),[slug,setSlug]=useState(""),[edited,setEdited]=useState(false),[username,setUsername]=useState(""),[dismissed,setDismissed]=useState(false);
 const suggest=(v:string)=>v.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,63).replace(/-+$/,"");
 if(state.ok)return <div className="stack"><p className="success-message" role="status">{state.message}</p><p><strong>{name}</strong> · {slug}</p><p>Username: {username}</p>{state.credential&&!dismissed&&<IssuedCredential credential={state.credential} onDismiss={()=>setDismissed(true)}/>}<Link href="/admin?bagian=pelanggan">Lihat daftar pelanggan</Link><button type="button" className="secondary" onClick={()=>location.reload()}>Aktivasi berikutnya</button></div>;
 return <form action={action} className="stack">{state.message?<p className="error" role="alert">{state.message}</p>:null}<fieldset disabled={!ready||pending} className="order-admin-fieldset"><legend>Informasi outlet</legend><label className="label">Nama outlet<input name="name" value={name} onChange={e=>{setName(e.target.value);if(!edited)setSlug(suggest(e.target.value));}} required maxLength={160}/></label><label className="label">Slug permanen<input name="slug" value={slug} onChange={e=>{setEdited(true);setSlug(e.target.value);}} required maxLength={63} pattern={"[a-z0-9]+(?:\\-[a-z0-9]+)*"}/></label><small className="muted">Slug tidak dapat diubah setelah aktivasi.</small></fieldset><fieldset disabled={!ready||pending} className="order-admin-fieldset"><legend>Akun pemilik</legend><label className="label">Username pemilik<input name="username" value={username} onChange={e=>setUsername(e.target.value)} pattern={"[a-zA-Z0-9][a-zA-Z0-9._@\\-]+"} required autoComplete="off" minLength={3} maxLength={120}/></label><p>Kata sandi sementara dibuat oleh sistem setelah aktivasi.</p></fieldset><fieldset disabled={!ready||pending} className="order-admin-fieldset"><legend>Langganan</legend><label className="label">Paket<select name="planId" required>{plans.map(p=><option key={p.id} value={p.id}>{p.name} · {rupiah(p.price)}</option>)}</select></label><label><input type="checkbox" name="paid" required/> Pembayaran langganan telah diterima</label></fieldset><SubmitButton disabled={!ready}>Buat akun dan aktifkan</SubmitButton></form>;
}
