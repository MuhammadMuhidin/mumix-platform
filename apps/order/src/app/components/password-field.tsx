"use client";
import {useId,useState} from "react";

type Props={
 label:string;
 name:string;
 autoComplete:"current-password"|"new-password";
 minLength?:number;
};

export default function PasswordField({label,name,autoComplete,minLength}:Props){
 const id=useId();
 const [visible,setVisible]=useState(false);
 return <div className="label order-password-field">
  <label htmlFor={id}>{label}</label>
  <div className="order-password-control">
   <input id={id} type={visible?"text":"password"} name={name} required minLength={minLength} maxLength={128} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false}/>
   <button type="button" className="order-password-toggle" aria-controls={id} aria-label={(visible?"Sembunyikan ":"Tampilkan ")+label.toLowerCase()} onClick={()=>setVisible(value=>!value)}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
     {visible?<><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.8 10.8 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.7M6.4 6.4C3.6 8.4 2 12 2 12s4 7 10 7a10 10 0 0 0 5.6-1.8"/></>:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>}
    </svg>
   </button>
  </div>
 </div>;
}
