"use client";
import type {EmailChangeStatus} from "@/shared/password-email/recovery.mjs";
import {useActionState,useId,useRef,useState,useTransition,type ReactNode,type FormEvent} from "react";
import Link from "next/link";
import SubmitButton from "@/app/components/submit-button";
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
 const activation=new Date(end).getTime()===0;
 const reactivation=!activation&&new Date(end).getTime()<=now;
 const expiry=plan?new Date(Math.max(now,new Date(end).getTime())+plan.duration*86400000):null;
 return <><label className="label">{activation?"Paket aktivasi":"Paket perpanjangan"}<select name="planId" value={selected} onChange={e=>setSelected(e.target.value)}>{plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{plan&&expiry?<div className="order-admin-preview"><strong>{rupiah(plan.price)}</strong><p>Estimasi masa berlaku baru: {expiry.toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})} WIB</p></div>:null}<label><input type="checkbox" name="paid" required/> Pembayaran diterima</label><SubmitButton>{activation?"Aktifkan langganan":reactivation?"Aktifkan kembali":"Perpanjang"}</SubmitButton></>;
}
type RecoveryAccount={
 passwordLabel:string;username:string;active:boolean;setupPending:boolean;hasEmail:boolean;emailVerified:boolean;emailChange:(EmailChangeStatus&{label:string;smtpLabel:string})|null;
 delivery:{purpose:"setup"|"reset";status:string;label:string;smtpLabel:string}|null;
};
const recoveryLabels={
 reset:"Reset kata sandi",
 resend_setup:"Kirim ulang email pengaturan kata sandi",
 resend_reset:"Kirim ulang email reset kata sandi",
 migrate:"Tetapkan email pelanggan",
 change_email:"Ubah email pelanggan",
 resend_email:"Kirim ulang konfirmasi email",
 cancel_email:"Batalkan perubahan email",
};

export function AccountFields({enabled,tenantId,owner}:{enabled:boolean;tenantId:string;owner?:RecoveryAccount}){
 const router=useRouter(),root=useRef<HTMLDivElement>(null),inFlight=useRef(false);
 const [active,setActive]=useState(enabled),[pending,setPending]=useState(false);
 const [refreshing,startRefresh]=useTransition();
 const [result,setResult]=useState<Awaited<ReturnType<typeof manageCustomerWithResult>>|null>(null);
 const [action,setAction]=useState<keyof typeof recoveryLabels|null>(null);
 const [email,setEmail]=useState("");
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(inFlight.current||result?.ok)return;
  const data=new FormData(e.currentTarget);
  inFlight.current=true;setPending(true);setResult(null);
  try{setResult(await manageCustomerWithResult(data));}
  catch{setResult({ok:false,message:"Perubahan akun belum dapat dikonfirmasi. Muat ulang dan periksa data terbaru."});}
  finally{inFlight.current=false;setPending(false);}
 }
 function finish(){
  setResult(null);setAction(null);
  root.current?.closest("dialog")?.close();
  router.refresh();
 }
 function choose(next:keyof typeof recoveryLabels){setResult(null);setEmail("");setAction(next);}
 return <div ref={root} className="order-admin-account-flow" aria-busy={pending||refreshing}>
  {result?.ok?<div className="order-admin-account-result">
   <p className="success-message" role="status">{result.message}</p>
   <button type="button" className="secondary" onClick={finish}>Tutup</button>
  </div>:action&&owner?<form className="stack order-admin-account-form" onSubmit={submit}>
   <input type="hidden" name="tenantId" value={tenantId}/>
   <input type="hidden" name="action" value={action}/>
   <fieldset className="order-admin-account-fields" disabled={pending}>
    <legend>{recoveryLabels[action]}</legend>
    {(action==="migrate"||action==="change_email")?<>
     <input type="hidden" name="username" value={owner.username}/>
     <p>{owner.hasEmail?"Email saat ini":"Nama pengguna lama"} <strong>{owner.username}</strong></p>
      <label>{action==="change_email"?"Email baru":"Email pelanggan"}<input type="email" name="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" maxLength={120} required/></label>
     <p>Identitas saat ini tetap berlaku hingga pelanggan mengonfirmasi email baru.</p>
    </>:action==="resend_email"||action==="cancel_email"?<>
     <input type="hidden" name="username" value={owner.username}/>
     <p>Email baru <strong>{owner.emailChange?.email}</strong></p>
    </>:<>
     <input type="hidden" name="email" value={owner.username}/>
     <p>Email tujuan <strong>{owner.username}</strong></p>
     <p>{action==="resend_setup"?"Tautan pengaturan sebelumnya akan dibatalkan.":"Sesi lama dicabut setelah pelanggan menyimpan kata sandi baru."}</p>
    </>}
    <label><input type="checkbox" name="confirmed" required/> Saya mengonfirmasi tindakan ini.</label>
    <button type="submit">{pending?"Memproses…":recoveryLabels[action]}</button>
    <button type="button" className="secondary" onClick={()=>{setAction(null);setResult(null);}}>Batal</button>
   </fieldset>
  </form>:<>
   <form className="stack order-admin-account-form" onSubmit={submit}>
    <input type="hidden" name="tenantId" value={tenantId}/>
    <input type="hidden" name="action" value="status"/>
    <fieldset className="order-admin-account-fields" disabled={pending}>
     <label><input type="checkbox" name="enabled" checked={active} onChange={e=>setActive(e.target.checked)}/> Outlet aktif</label>
     {active!==enabled?<label><input type="checkbox" name="confirmed" required/> Saya mengonfirmasi perubahan akses akun.</label>:null}
     <button type="submit" disabled={active===enabled}>{pending?"Menyimpan…":"Simpan akun"}</button>
    </fieldset>
   </form>
   {owner&&<div className="stack">
    <p>Verifikasi email: {owner.emailVerified?"Terverifikasi":"Belum terverifikasi"}</p>
    {owner.emailChange&&<p>Perubahan email: {owner.emailChange.label}{owner.emailChange.status==="pending"&&<> · {owner.emailChange.email} · {owner.emailChange.smtpLabel}</>}</p>}
    {enabled&&owner.active&&owner.emailChange&&(owner.emailChange.status==="pending"||owner.emailChange.status==="expired")&&<button type="button" className="secondary" disabled={pending} onClick={()=>choose("resend_email")}>{recoveryLabels.resend_email}</button>}
    {enabled&&owner.active&&owner.emailChange?.status==="pending"&&<button type="button" className="secondary" disabled={pending} onClick={()=>choose("cancel_email")}>{recoveryLabels.cancel_email}</button>}
    <p>Kata sandi: <strong>{owner.passwordLabel}</strong></p>
     {owner.delivery&&!["completed","expired"].includes(owner.delivery.status)&&<p>Pengiriman email kata sandi: {owner.delivery.smtpLabel}</p>}
    {owner.delivery&&<button type="button" className="secondary" disabled={pending||refreshing} onClick={()=>startRefresh(()=>router.refresh())}>{refreshing?"Memuat…":"Perbarui status kata sandi"}</button>}
    {owner.hasEmail&&enabled&&owner.active&&owner.emailChange?.status!=="pending"&&<button type="button" className="secondary" disabled={pending} onClick={()=>choose("change_email")}>{recoveryLabels.change_email}</button>}
     {!owner.hasEmail&&enabled&&owner.active&&owner.emailChange?.status!=="pending"?<button type="button" className="secondary" disabled={pending} onClick={()=>choose("migrate")}>{recoveryLabels.migrate}</button>:
     enabled&&owner.active&&(owner.setupPending?
      <button type="button" className="secondary" disabled={pending} onClick={()=>choose("resend_setup")}>{recoveryLabels.resend_setup}</button>:<>
       <button type="button" className="secondary" disabled={pending} onClick={()=>choose("reset")}>{recoveryLabels.reset}</button>
       {owner.delivery?.purpose==="reset"&&owner.delivery.status!=="completed"&&<button type="button" className="secondary" disabled={pending} onClick={()=>choose("resend_reset")}>{recoveryLabels.resend_reset}</button>}
      </>)}
   </div>}
  </>}
  {result&&!result.ok&&<p className="error" role="alert">{result.message}</p>}
 </div>;
}

export function PlanFields({plan}:{plan?:{name:string;description:string;duration:number;price:string;regular:string;featured:boolean;active:boolean}}){
 const [price,setPrice]=useState(plan?.price??""),[regular,setRegular]=useState(plan?.regular??"");
 const invalid=regular!==""&&price!==""&&Number(regular)<=Number(price);
 return <><label className="label">Nama<input name="name" defaultValue={plan?.name} required maxLength={100}/></label><label className="label">Deskripsi<textarea name="description" defaultValue={plan?.description} maxLength={2000}/></label><label className="label">Durasi (hari)<input name="durationDays" defaultValue={plan?.duration} type="number" min={1} max={3660} required/></label><label className="label">Harga jual (rupiah)<input name="price" type="number" min={0} max={1000000000000} step={1} value={price} onChange={e=>setPrice(e.target.value)} required/></label><label className="label">Harga normal (opsional)<input name="regularPrice" type="number" min={1} max={1000000000000} step={1} value={regular} onChange={e=>setRegular(e.target.value)} aria-invalid={invalid}/></label>{invalid?<p className="error" role="alert">Harga normal harus lebih besar dari harga jual.</p>:<small className="muted">Kosongkan jika tidak ada harga pembanding.</small>}<label><input name="featured" type="checkbox" defaultChecked={plan?.featured}/> Paket unggulan</label><small className="muted">Memilih unggulan baru menggantikan unggulan aktif sebelumnya.</small>{plan?<label><input name="active" type="checkbox" defaultChecked={plan.active}/> Aktif</label>:null}<SubmitButton disabled={invalid}>{plan?"Simpan":"Simpan paket"}</SubmitButton></>;
}
export function Activation(){
 const [state,action,pending]=useActionState(activateWithResult,{ok:false,message:""});
 const [name,setName]=useState(""),[slug,setSlug]=useState(""),[edited,setEdited]=useState(false),[username,setUsername]=useState("");
 const suggest=(v:string)=>v.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,63).replace(/-+$/,"");
 if(state.ok)return <div className="stack"><p className="success-message" role="status">{state.message}</p><p><strong>{name}</strong> · {slug}</p><p>Email {state.email}</p><p>Status awal pengiriman · <strong>Menunggu pengiriman</strong></p><Link href="/admin?bagian=pelanggan">Lihat daftar pelanggan</Link><button type="button" className="secondary" onClick={()=>location.reload()}>Buat akun berikutnya</button></div>;
 return <form action={action} className="stack">{state.message?<p className="error" role="alert">{state.message}</p>:null}<fieldset disabled={pending} className="order-admin-fieldset"><legend>Informasi outlet</legend><label className="label">Nama outlet<input name="name" value={name} onChange={e=>{setName(e.target.value);if(!edited)setSlug(suggest(e.target.value));}} required maxLength={160}/></label><label className="label">Slug permanen<input name="slug" value={slug} onChange={e=>{setEdited(true);setSlug(e.target.value);}} required maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*"/></label><small className="muted">Slug tidak dapat diubah setelah aktivasi.</small></fieldset><fieldset disabled={pending} className="order-admin-fieldset"><legend>Akun pemilik</legend><label className="label">Email pemilik<input type="email" name="username" value={username} onChange={e=>setUsername(e.target.value)} required autoComplete="email" maxLength={120}/></label><p>Pelanggan menerima tautan pengaturan kata sandi melalui email. Aktifkan langganan setelah pembayaran diterima.</p></fieldset><SubmitButton>Buat akun</SubmitButton></form>;
}
