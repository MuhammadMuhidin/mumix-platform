'use client';
import {useEffect,useId,useRef,useState} from 'react';
export function Modal({title,children,onClose,busy=false,hideClose=false}){
 const dialog=useRef(null),id=useId();
 useEffect(()=>{const d=dialog.current,previous=document.activeElement;d.showModal();return()=>{if(d.open)d.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
 return <dialog ref={dialog} className="booking-work-modal" aria-labelledby={id} onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><div className="booking-work-modal-body"><header><h2 id={id}>{title}</h2>{!hideClose&&<button type="button" className="booking-work-secondary" disabled={busy} onClick={onClose}>Tutup</button>}</header>{children}</div></dialog>;
}
export function Empty({children}){return <div className="booking-work-empty"><span aria-hidden="true">◇</span><p>{children}</p></div>;}
export function Notice({message,success=false}){const [hidden,setHidden]=useState(false);useEffect(()=>{if(!message)return;const show=window.setTimeout(()=>setHidden(false),0);const hide=success?window.setTimeout(()=>setHidden(true),5000):null;return()=>{clearTimeout(show);if(hide)clearTimeout(hide);};},[message,success]);return message&&!hidden?<div className={'booking-work-notice booking-work-toast '+(success?'is-success':'is-error')}><span role={success?'status':'alert'}>{message}</span><button type="button" aria-label="Tutup notifikasi" onClick={()=>setHidden(true)}>×</button></div>:null;}
export function Status({children,active}){return <span className="booking-work-status" data-active={active}>{children}</span>;}
export function Stats({items}){return <div className="booking-work-stats">{items.map(([label,value])=><article key={label}><small>{label}</small><strong>{value}</strong></article>)}</div>;}
export function Tabs({items,value,onChange}){return <div className="booking-work-tabs" role="group" aria-label="Pilihan tampilan">{items.map(([key,label])=><button type="button" key={key} aria-pressed={value===key} onClick={()=>onChange(key)}>{label}</button>)}</div>;}
export function CreateModal({title,label,children,busy=false}){const [open,setOpen]=useState(false);return <><button type="button" onClick={()=>setOpen(true)}>{label}</button>{open&&<Modal title={title} busy={busy} onClose={()=>setOpen(false)}>{children}</Modal>}</>;}
