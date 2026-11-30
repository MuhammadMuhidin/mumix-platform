"use client";
import SubmitButton from "./submit-button";
import {useState} from "react";
import {checkoutAction} from "@/app/dashboard/orders/actions";
export default function CheckoutForm({id,method,total,confirmationKey}:{id:string;method:{id:string;name:string;kind:"CASH"|"NON_CASH"};total:number;confirmationKey:string}){
 const [tendered,setTendered]=useState(String(total));
 const n=Number(tendered),valid=/^\d{1,13}$/.test(tendered)&&Number.isSafeInteger(n)&&n>=total&&n<=1e12;
 return <form className="stack" action={checkoutAction}><input type="hidden" name="action" value="confirm"/><input type="hidden" name="orderId" value={id}/><input type="hidden" name="methodId" value={method.id}/><input type="hidden" name="key" value={confirmationKey}/><strong>{method.name}</strong>{method.kind==="CASH"?<label className="label">Uang diterima (Rp)<input name="tendered" value={tendered} onChange={e=>setTendered(e.target.value)} inputMode="numeric" required/></label>:<input type="hidden" name="tendered" value={total}/>}<p className="success-message">{method.kind==="CASH"&&valid?"Kembalian Rp"+(n-total).toLocaleString("id-ID"):"Total Rp"+total.toLocaleString("id-ID")}</p><label><input type="checkbox" name="confirmed" required style={{width:"auto",minHeight:0}}/> Dana telah diterima dan transaksi tidak dapat dibatalkan.</label><SubmitButton disabled={method.kind==="CASH"&&!valid}>Konfirmasi lunas</SubmitButton></form>;
}
