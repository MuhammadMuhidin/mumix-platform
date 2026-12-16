"use client";
import {useActionState,useId,useRef,useState,useTransition,type ReactNode,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import IssuedCredential from "@/app/components/issued-credential";
import {quickOperationalAction,manageCashierWithResult} from "./manage/actions";
import {calculateTotals} from "@/modules/order/pricing";
import {percentageToBps} from "@/modules/tenant/fee-percentage";
export function OwnerModal({title,label,children,primary=false,resetOnClose=false}:{title:string;label:string;children:ReactNode;primary?:boolean;resetOnClose?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId(),[open,setOpen]=useState(false);
 return <><button ref={trigger} type="button" className={primary?"":"secondary"} onClick={()=>{setOpen(true);dialog.current?.showModal();}}>{label}</button><dialog ref={dialog} className="owner-dialog mumix-modal" aria-labelledby={id} onClose={()=>{setOpen(false);trigger.current?.focus();}} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}><div className="owner-dialog-inner"><div className="summary mumix-modal-heading"><h2 id={id}>{title}</h2><button type="button" className="secondary" onClick={()=>dialog.current?.close()}>Tutup</button></div>{(!resetOnClose||open)&&children}</div></dialog></>;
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
export function CashierForm({id,active=true}:{id?:string;active?:boolean}){
 const router=useRouter(),[state,action,pending]=useActionState(manageCashierWithResult,{ok:false,message:""}),[dismissed,setDismissed]=useState<object|null>(null);
 const credential=state.credential&&dismissed!==state?state.credential:null;
 return <><form className="stack" action={action}><fieldset disabled={pending||!!credential||(!id&&state.ok)}>{id?<input type="hidden" name="id" value={id}/>:<label>Username<input name="username" required minLength={3} maxLength={120} autoComplete="off"/></label>}<label><input name="active" type="checkbox" defaultChecked={active}/> Aktif</label>{id?<label><input name="reset" type="checkbox"/> Reset kata sandi sementara (24 jam)</label>:<p>Kata sandi acak dibuat setelah akun tersimpan.</p>}<button type="submit" disabled={pending}>{pending?"Memproses…":id?"Simpan":"Buat kasir"}</button></fieldset></form>{state.message&&<p role={state.ok?"status":"alert"}>{state.message}</p>}{credential?<IssuedCredential credential={credential} onDismiss={()=>{setDismissed(state);router.refresh();}}/>:state.ok&&dismissed!==state?<button type="button" className="secondary" onClick={()=>{setDismissed(state);router.refresh();}}>Perbarui daftar</button>:null}</>;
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
