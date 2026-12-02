import {isTerminal} from './state.mjs';

// Presentation only: exceptional receipts remain supported for every terminal booking.
export function paymentPresentation({status,paymentMode,total,policy}){
 const free=total===0;
 const label=free?'Gratis':paymentMode==='prepaid'?'Lunas di muka':paymentMode==='deposit'?'DP':paymentMode==='onsite'?'Bayar di tempat':'Tidak diketahui';
 const settlement=!free&&['deposit','onsite'].includes(paymentMode)?(policy?.settleBefore==='checkin'?'Lunas sebelum check-in':policy?.settleBefore==='complete'?'Lunas sebelum selesai':null):null;
 const reconciliation=!isTerminal(status)?'none':total>0&&['deposit','prepaid'].includes(paymentMode)?'primary':'exception';
 return {label,settlement,reconciliation};
}
