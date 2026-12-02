// Missing flags preserve policies created before explicit controls.
export const cancellationAllowed=p=>p?.cancellationEnabled!==false;
export const refundRulesFor=p=>p?.refundEnabled===false?[]:(p?.refundRules??[]);
export const rescheduleAllowed=p=>Boolean(p?.reschedule?.enabled&&p.reschedule.maxChanges>0);
export function policyView(p){return {cancellationEnabled:cancellationAllowed(p),refundEnabled:refundRulesFor(p).some(r=>r.percent>0),refundRules:refundRulesFor(p),reschedule:p?.reschedule??{enabled:false,maxChanges:0,cutoffMinutes:0},noShowRefundPercent:p?.noShowRefundPercent??null};}
export function durationText(minutes){const d=Math.floor(minutes/1440),h=Math.floor(minutes%1440/60),m=minutes%60;return [d&&d+' hari',h&&h+' jam',m&&m+' menit'].filter(Boolean).join(' ')||'0 menit';}
export function reservationTerms(p,total){
 const v=policyView(p),rows=[
 ['Pembatalan',v.cancellationEnabled?'Pengunjung dapat mengajukan pembatalan sesuai status reservasi.':'Reservasi tidak dapat dibatalkan oleh pengunjung.',!v.cancellationEnabled],
 ['Perubahan jadwal',rescheduleAllowed(v)?'Maksimal '+v.reschedule.maxChanges+' kali, paling lambat '+durationText(v.reschedule.cutoffMinutes)+' sebelum jadwal.':'Jadwal reservasi tidak dapat diubah oleh pengunjung.',!rescheduleAllowed(v)]];
 if(Number(total)>0){
  const positive=v.refundRules.some(r=>r.percent>0),rules=[...v.refundRules].sort((a,b)=>b.minMinutes-a.minMinutes);
  rows.push(['Pengembalian dana',!v.cancellationEnabled?'Dana tidak dapat dikembalikan atas pembatalan oleh pengunjung.':positive?rules.map(r=>(r.minMinutes?'Minimal '+durationText(r.minMinutes)+' sebelum jadwal':'Tanpa batas minimum waktu')+': '+r.percent+'%').join('; ')+(rules.some(r=>r.minMinutes===0)?'.':'; di bawah batas terakhir: 0%.'):'Dana tidak dapat dikembalikan atas pembatalan oleh pengunjung.',!v.cancellationEnabled||!positive]);
  if(v.noShowRefundPercent!==null)rows.push(['Tidak hadir','Pengembalian jika tidak hadir: '+v.noShowRefundPercent+'% dari dana bersih terverifikasi.',v.noShowRefundPercent===0]);
  else rows.push(['Tidak hadir',positive?'Pengembalian mengikuti aturan waktu pembatalan.':'Tidak ada pengembalian jika tidak hadir.',!positive]);
 }
 return rows;
}
export const paymentIssueLabels={late:'Pembayaran terlambat',duplicate:'Pembayaran ganda',wrong:'Salah transfer'};
export function ledgerDocumentKind(row){return row.kind==='refund'?'refund':row.additional||row.evidence_id?'additional':'receipt';}
export const ledgerDocumentTitle={receipt:'Kuitansi pembayaran',refund:'Kuitansi pengembalian dana',additional:'Bukti penerimaan dana tambahan'};
