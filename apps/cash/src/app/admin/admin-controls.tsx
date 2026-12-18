"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ActionForm } from "../forms";
import { formatMoney } from "@/modules/finance/input";

export function AdminModal({label,title,children,secondary=false,accountRefresh=false}:{
  label:string;title:string;children:ReactNode;secondary?:boolean;accountRefresh?:boolean;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const id=useId();
  const [open,setOpen]=useState(false);
  return <>
    <button ref={trigger} type="button" className={secondary?"secondary":undefined} onClick={()=>{setOpen(true);dialog.current?.showModal();}}>{label}</button>
    <dialog ref={dialog} className="cash-admin-modal mumix-modal" data-account-refresh={accountRefresh?true:undefined} aria-labelledby={id} onClose={()=>{setOpen(false);trigger.current?.focus();}}>
      <div className="cash-admin-dialog-inner"><div className="cash-admin-dialog-heading mumix-modal-heading"><h2 id={id}>{title}</h2><button type="button" className="secondary" onClick={()=>dialog.current?.close()}>Tutup</button></div>
      <div className="cash-admin-dialog-body mumix-modal-body">{open&&children}</div></div>
    </dialog>
  </>;
}

type Choice={id:string;name:string;days:number;price:string};
export function SubscriptionAction({customerId,email,entitlement,endsAt,asOf,choices}:{
  customerId:string;email:string;entitlement:string;endsAt:string|null;asOf:string;choices:Choice[];
}) {
  const [choice,setChoice]=useState(choices[0]?.id??"");
  const selected=choices.find(p=>p.id===choice)??choices[0];
  const activation=["PENDING","REVOKED"].includes(entitlement);
  const label=activation?"Aktifkan":entitlement==="EXPIRED"?"Aktifkan kembali":"Perpanjang";
  if(!selected||(!activation&&!endsAt))return null;
  const base=Math.max(Date.parse(asOf),activation?0:Date.parse(endsAt!));
  const estimate=new Date(base+selected.days*86400000);
  const date=new Intl.DateTimeFormat("id-ID",{dateStyle:"long",timeStyle:"short",timeZone:"Asia/Jakarta"}).format(estimate);
  const confirmation=[email,selected.name+" · "+formatMoney(selected.price)+" · "+selected.days+" hari","Estimasi berakhir: "+date+" WIB","Konfirmasi bahwa pembayaran diterima dan terapkan masa aktif sesuai paket terpilih?"].join("\n");
  return <div className="cash-admin-subscription-form">
    <label>Paket langganan<select value={selected.id} onChange={e=>setChoice(e.target.value)}>{choices.map(p=><option value={p.id} key={p.id}>{p.name} · {formatMoney(p.price)} · {p.days} hari</option>)}</select></label>
    <p className="cash-admin-preview">Estimasi berakhir: <strong>{date} WIB</strong></p>
    <ActionForm path="/api/admin/subscriptions" label={label}
      fixed={{customerId,planId:selected.id,action:activation?"ACTIVATE":"RENEW",...(!activation&&endsAt?{expectedEnd:endsAt}:{})}}
      confirmText={confirmation} successMessage={activation?"Langganan berhasil diaktifkan.":"Langganan berhasil diperpanjang."}/>
  </div>;
}
