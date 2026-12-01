"use client";
import {useId,useRef,useState,useEffect,type ReactNode} from "react";
export function CustomerModal({label,title,children,tone="secondary"}:{label:string;title?:string;children:ReactNode;tone?:"secondary"|"income"|"expense"|"primary"}){
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
 const [open,setOpen]=useState(false);
 return <><button type="button" ref={trigger} className={"cash-customer-action "+tone} onClick={()=>{setOpen(true);dialog.current?.showModal();}}>{label}</button><dialog className="cash-customer-dialog" ref={dialog} aria-labelledby={id} onClose={()=>{setOpen(false);trigger.current?.focus();}}><div className="row"><h2 id={id}>{title??label}</h2><button type="button" className="secondary" onClick={()=>dialog.current?.close()}>Tutup</button></div>{open&&children}</dialog></>;
}

export function ProofPreview({id}:{id:string}){
 const [url,setUrl]=useState(""),[error,setError]=useState("");
 useEffect(()=>{
  const controller=new AbortController();const reader=new FileReader();
  fetch("/api/customer/proofs?id="+encodeURIComponent(id),{cache:"no-store",signal:controller.signal}).then(async r=>{
   if(!r.ok||r.headers.get("content-type")?.split(";")[0]!=="image/jpeg")throw Error("Bukti tidak dapat dimuat.");
   const blob=await r.blob();if(controller.signal.aborted)return;
   reader.onload=()=>{if(!controller.signal.aborted&&typeof reader.result==="string")setUrl(reader.result);};
   reader.onerror=()=>{if(!controller.signal.aborted)setError("Bukti tidak dapat dimuat.");};
   reader.readAsDataURL(blob);
  }).catch(()=>{if(!controller.signal.aborted)setError("Bukti tidak dapat dimuat. Coba unduh bukti.");});
  return()=>{controller.abort();if(reader.readyState===FileReader.LOADING)reader.abort();};
 },[id]);
 // The authenticated endpoint serves sanitized JPEG; no third-party image host is involved.
 if(error)return <p role="alert">{error}</p>;
 if(!url)return <p role="status">Memuat bukti pembayaran…</p>;
 // eslint-disable-next-line @next/next/no-img-element
 return <img src={url} alt="Bukti pembayaran yang diunggah anggota"/>;
}
