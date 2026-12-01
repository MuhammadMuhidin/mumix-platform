"use client";
import {useId,useRef,useState,type ReactNode} from "react";
export function CustomerModal({label,title,children,tone="secondary"}:{label:string;title?:string;children:ReactNode;tone?:"secondary"|"income"|"expense"|"primary"}){
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
 const [open,setOpen]=useState(false);
 return <><button type="button" ref={trigger} className={"cash-customer-action "+tone} onClick={()=>{setOpen(true);dialog.current?.showModal();}}>{label}</button><dialog className="cash-customer-dialog" ref={dialog} aria-labelledby={id} onClose={()=>{setOpen(false);trigger.current?.focus();}}><div className="row"><h2 id={id}>{title??label}</h2><button type="button" className="secondary" onClick={()=>dialog.current?.close()}>Tutup</button></div>{open&&children}</dialog></>;
}
