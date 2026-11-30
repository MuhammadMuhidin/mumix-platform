"use client";
import SubmitButton from "./submit-button";
import {checkoutAction} from "@/app/dashboard/orders/actions";
export default function RecoveryForm({id,confirmationKey,total,method,cash}:{id:string;confirmationKey:string;total:number;method:string;cash:boolean}){
 return <form className="stack panel" action={checkoutAction}><h3>Catat dana yang telah diterima</h3><p>Hanya untuk pembayaran yang telah diverifikasi; jangan menerima uang lagi. {method}</p><input type="hidden" name="action" value="recover"/><input type="hidden" name="orderId" value={id}/><input type="hidden" name="key" value={confirmationKey}/>{cash?<label className="label">Uang yang telah diterima (Rp)<input name="tendered" type="number" min={total} max={1000000000000} required defaultValue={total}/></label>:<input type="hidden" name="tendered" value={total}/>}<label className="label">Bukti atau alasan verifikasi<input name="reason" maxLength={500} required/></label><label><input name="confirmed" type="checkbox" required style={{width:"auto",minHeight:0}}/> Saya telah memeriksa penerimaan dana dan tidak menerima pembayaran ulang.</label><SubmitButton>Catat pembayaran terverifikasi</SubmitButton></form>;
}
