// Missing flags preserve policies created before explicit controls.
export const cancellationAllowed=p=>p?.cancellationEnabled!==false;
export const refundRulesFor=p=>p?.refundEnabled===false?[]:(p?.refundRules??[]);
export const rescheduleAllowed=p=>Boolean(p?.reschedule?.enabled&&p.reschedule.maxChanges>0);
export const publicRescheduleAllowed=p=>p?.operatorOnlyReschedule!==true;
export function policyView(p){return {...(p?.operatorOnlyReschedule===true?{operatorOnlyReschedule:true}:{}),cancellationEnabled:cancellationAllowed(p),refundEnabled:refundRulesFor(p).some(r=>r.percent>0),refundRules:refundRulesFor(p),reschedule:p?.reschedule??{enabled:false,maxChanges:0,cutoffMinutes:0},noShowRefundPercent:p?.noShowRefundPercent??null};}
export function durationText(minutes){const d=Math.floor(minutes/1440),h=Math.floor(minutes%1440/60),m=minutes%60;return [d&&d+' hari',h&&h+' jam',m&&m+' menit'].filter(Boolean).join(' ')||'0 menit';}
export function reservationTerms(p,total){
 const v=policyView(p),rows=[
 ['Pembatalan',v.cancellationEnabled?'Pengunjung dapat mengajukan sesuai status.':'Pengunjung tidak dapat membatalkan.',!v.cancellationEnabled],
 ['Ubah jadwal',rescheduleAllowed(v)?(v.operatorOnlyReschedule?'Hubungi pengelola. ':'')+'Maks. '+v.reschedule.maxChanges+' kali; paling lambat '+durationText(v.reschedule.cutoffMinutes)+' sebelum jadwal.':'Pengunjung tidak dapat mengubah jadwal.',!rescheduleAllowed(v)]];
 if(Number(total)>0){
  const positive=v.refundRules.some(r=>r.percent>0),rules=[...v.refundRules].sort((a,b)=>b.minMinutes-a.minMinutes);
  rows.push(['Pengembalian dana',!v.cancellationEnabled?'Tidak ada pengembalian jika pengunjung membatalkan.':positive?rules.map(r=>r.minMinutes?'≥ '+durationText(r.minMinutes)+' sebelum jadwal: '+r.percent+'%':r.percent+'%').join('; ')+(rules.some(r=>r.minMinutes===0)?'.':'; kurang dari '+durationText(rules.at(-1).minMinutes)+' sebelum jadwal: 0%.'):'Tidak ada pengembalian jika pengunjung membatalkan.',!v.cancellationEnabled||!positive]);
  if(v.noShowRefundPercent!==null)rows.push(['Tidak hadir',v.noShowRefundPercent+'% dari dana bersih terverifikasi dikembalikan.',v.noShowRefundPercent===0]);
  else rows.push(['Tidak hadir',positive?'Pengembalian sesuai waktu pembatalan.':'Tidak ada pengembalian dana.',!positive]);
 }
 return rows;
}
export function ledgerDocumentKind(row){return row.kind==='refund'?'refund':row.additional||row.evidence_id?'additional':'receipt';}
export const ledgerDocumentTitle={receipt:'Kuitansi pembayaran',refund:'Kuitansi pengembalian dana',additional:'Bukti penerimaan dana tambahan'};
