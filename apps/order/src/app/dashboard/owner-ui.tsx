"use client";
import {useId,useRef,useState,useTransition,type ReactNode,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {quickOperationalAction} from "./manage/actions";
import {calculateTotals} from "@/modules/order/pricing";
import {percentageToBps} from "@/modules/tenant/fee-percentage";
export function OwnerModal({title,label,children,primary=false}:{title:string;label:string;children:ReactNode;primary?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
 return <><button ref={trigger} type="button" className={primary?"":"secondary"} onClick={()=>dialog.current?.showModal()}>{label}</button><dialog ref={dialog} className="owner-dialog" aria-labelledby={id} onClose={()=>trigger.current?.focus()} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}><div className="owner-dialog-inner"><div className="summary"><h2 id={id}>{title}</h2><button type="button" className="secondary" onClick={()=>dialog.current?.close()}>Tutup</button></div>{children}</div></dialog></>;
}
export function OperationalToggle({kind,id,entity,value,label}:{kind:"pause"|"availability";id?:string;entity?:"menu"|"option";value:boolean;label:string}){
 const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[failed,setFailed]=useState(false),[refreshing,startTransition]=useTransition();
 const current=value;
 async function toggle(){
  if(busy||refreshing)return;
  setBusy(true);setMessage("");
  try{
   const next=!current,result=await quickOperationalAction({kind,id,entity,value:next});
   if(!result.ok)throw Error();
   setFailed(false);setMessage("Perubahan disimpan.");startTransition(()=>router.refresh());
  }catch{setFailed(true);setMessage("Perubahan gagal. Coba lagi.");}finally{setBusy(false);}
 }
 return <div className="stack"><div className="summary"><span>{label}</span><button type="button" role="switch" aria-label={label} aria-checked={current} disabled={busy||refreshing} onClick={toggle} className="owner-switch"><span aria-hidden="true"/><span>{current?"Ya":"Tidak"}</span></button></div>{message?<span role={failed?"alert":"status"} className={failed?"error":"success-message"}>{message}</span>:null}</div>;
}
export function ConfirmForm({children,action,className="stack"}:{children:ReactNode;action:(form:FormData)=>void|Promise<void>;className?:string}){
 function confirm(e:FormEvent<HTMLFormElement>){
  const data=new FormData(e.currentTarget);
  if(data.get("archive")==="on"&&!window.confirm("Hapus atau arsipkan data ini? Riwayat transaksi tetap dipertahankan.")){e.preventDefault();return;}
  if(data.get("rotate")==="on"&&!window.confirm("QR lama tidak akan berlaku. Lanjutkan rotasi?")){e.preventDefault();return;}
  if(data.get("kind")==="cashier"&&data.get("id")&&!window.confirm("Simpan perubahan akses akun kasir?"))e.preventDefault();
 }
 return <form className={className} action={action} onSubmit={confirm}>{children}</form>;
}
export function PasswordField({label,required=true}:{label:string;required?:boolean}){
 const [value,setValue]=useState(""),[show,setShow]=useState(false),[copied,setCopied]=useState("");
 return <div className="stack"><label className="label">{label}<input name="password" type={show?"text":"password"} autoComplete="new-password" required={required} minLength={15} maxLength={128} value={value} onChange={e=>setValue(e.target.value)}/></label><div className="summary"><button type="button" className="secondary" onClick={()=>setShow(v=>!v)}>{show?"Sembunyikan":"Tampilkan"} kata sandi</button><button type="button" className="secondary" onClick={()=>setValue(Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,"0")).join(""))}>Buat otomatis</button><button type="button" className="secondary" disabled={!value} onClick={async()=>{try{await navigator.clipboard.writeText(value);setCopied("Kata sandi disalin.");}catch{setCopied("Gagal menyalin. Tampilkan kata sandi untuk menyalin manual.");}}}>Salin</button></div>{copied?<span role="status">{copied}</span>:null}<small className="muted">Salin dan kirim secara privat sebelum menyimpan.</small></div>;
}
export function FeePreview({children,service,tax,base}:{children:ReactNode;service:string;tax:string;base:"SUBTOTAL"|"SUBTOTAL_WITH_SERVICE"}){
 const [s,setS]=useState(service),[t,setT]=useState(tax),[b,setB]=useState(base),[subtotal,setSubtotal]=useState("100000");
 let result:ReturnType<typeof calculateTotals>|null=null;
 try{if(!/^\d+$/.test(subtotal))throw Error();result=calculateTotals([{unitPrice:Number(subtotal),quantity:1,additions:[]}],{serviceBps:percentageToBps(s),taxBps:percentageToBps(t),taxBase:b});}catch{/* Invalid inputs are explained below. */}
 const rp=(n:number)=>"Rp"+n.toLocaleString("id-ID");
 return <div className="stack" onChange={e=>{const el=e.target;if(el instanceof HTMLInputElement||el instanceof HTMLSelectElement){if(el.name==="servicePercent")setS(el.value);if(el.name==="taxPercent")setT(el.value);if(el.name==="taxBase")setB(el.value as typeof base);}}}>{children}<div className="owner-preview stack"><h3>Simulasi biaya</h3><label className="label">Contoh subtotal (Rp)<input type="number" min={0} value={subtotal} onChange={e=>setSubtotal(e.target.value)}/></label>{result?<><div className="summary"><span>Biaya layanan</span><strong>{rp(result.serviceFee)}</strong></div><div className="summary"><span>Pajak</span><strong>{rp(result.tax)}</strong></div><div className="summary"><span>Total pembayaran</span><strong>{rp(result.total)}</strong></div></>:<p className="muted">Isi subtotal dan tarif yang valid.</p>}</div></div>;
}
export function OwnerToast({error=false,message}:{error?:boolean;message:string}){
 const [visible,setVisible]=useState(true);
 return visible?<div className={"owner-toast "+(error?"error":"success-message")}><span role={error?"alert":"status"}>{message}</span><button type="button" className="secondary" onClick={()=>setVisible(false)}>Tutup</button></div>:null;
}
