// Reservation payment presentation only; no bank reconciliation controls.
/** @param {{paymentMode?: string, total: number, policy?: {settleBefore?: string}, status?: string}} data */
export function paymentPresentation({paymentMode,total,policy}){
 const free=total===0;
 const label=free?'Gratis':paymentMode==='prepaid'?'Lunas di muka':paymentMode==='deposit'?'DP':paymentMode==='onsite'?'Bayar di tempat':'Tidak diketahui';
 const settlement=!free&&['deposit','onsite'].includes(paymentMode)?(policy?.settleBefore==='checkin'?'Lunas sebelum check-in':policy?.settleBefore==='complete'?'Lunas sebelum selesai':null):null;
 return {label,settlement};
}
